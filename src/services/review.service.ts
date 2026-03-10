import path from 'path';
import fs from 'fs/promises';
import { RECOMMENDATION, REVIEW_MARKER, SEVERITY_ICONS } from '../constants';
import type {
  ContextSettings,
  FileChange,
  LockOptions,
  RedisClient,
  ReviewContext,
  ReviewResult,
  ReviewSummary,
  Severity,
} from '../types';
import { getLock } from '../utils/lock';
import logger from '../utils/logger';
import BitbucketService from './bitbucket.service';
import ClaudeService from './claude.service';

// Singleton instances
let bitbucketInstance: BitbucketService | null = null;
let claudeInstance: ClaudeService | null = null;

class ReviewService {
  private bitbucket: BitbucketService;
  private claude: ClaudeService;
  private contextSettings: ContextSettings | null;

  constructor() {
    if (!bitbucketInstance) {
      bitbucketInstance = new BitbucketService();
    }
    if (!claudeInstance) {
      claudeInstance = new ClaudeService();
    }

    this.bitbucket = bitbucketInstance;
    this.claude = claudeInstance;
    this.contextSettings = null;
  }

  /**
   * Start the AI client (must be called before processing jobs)
   */
  async startAIClient(): Promise<void> {
    await this.claude.start();
  }

  /**
   * Stop the AI client (call on graceful shutdown)
   */
  async stopAIClient(): Promise<void> {
    await this.claude.stop();
  }

  /**
   * Load context settings
   */
  async loadContextSettings(): Promise<ContextSettings> {
    if (this.contextSettings) return this.contextSettings;

    try {
      const settingsPath = path.join(__dirname, '../../config/context-settings.json');
      const content = await fs.readFile(settingsPath, 'utf-8');
      this.contextSettings = JSON.parse(content) as ContextSettings;
      return this.contextSettings;
    } catch (error) {
      logger.error('Failed to load context settings', { error: (error as Error).message });
      return {
        repository: { enabled: true },
        pullRequest: { includeDiff: true, includeFullFileContent: true },
        metadata: { includePRDescription: true },
      };
    }
  }

  /**
   * Gather all context for PR review
   */
  async gatherContext(repoSlug: string, pullRequestId: number): Promise<ReviewContext> {
    logger.info('Gathering context for PR review', { repoSlug, pullRequestId });

    const settings = await this.loadContextSettings();
    const context: ReviewContext = {
      pullRequestId,
      repoSlug,
    };

    try {
      const pr = await this.bitbucket.getPullRequest(repoSlug, pullRequestId);

      if (settings.metadata?.includePRTitle) {
        context.prTitle = pr.title;
      }
      if (settings.metadata?.includePRDescription) {
        context.prDescription = pr.description;
      }
      if (settings.metadata?.includePRAuthor) {
        context.prAuthor = pr.author?.display_name || pr.author?.nickname;
      }
      if (settings.metadata?.includeSourceBranch) {
        context.sourceBranch = pr.source?.branch?.name;
      }
      if (settings.metadata?.includeTargetBranch) {
        context.targetBranch = pr.destination?.branch?.name;
      }

      const sourceCommit = pr.source?.commit?.hash;

      if (settings.pullRequest?.includeDiff) {
        context.diff = await this.bitbucket.getPullRequestDiff(repoSlug, pullRequestId);
      }

      const files = await this.bitbucket.getPullRequestFiles(repoSlug, pullRequestId);
      context.filesChanged = files.map((f) => ({
        path: f.new?.path || f.old?.path || '',
        linesAdded: f.lines_added || 0,
        linesRemoved: f.lines_removed || 0,
        status: f.status,
      }));

      if (settings.pullRequest?.includeCommitMessages) {
        const commits = await this.bitbucket.getPullRequestCommits(repoSlug, pullRequestId);
        context.commitMessages = commits
          .slice(0, settings.pullRequest?.maxCommits || 10)
          .map((c) => `${c.hash.substring(0, 7)}: ${c.message}`);
      }

      if (settings.pullRequest?.includeFullFileContent && sourceCommit) {
        context.fullFileContents = await this.getFullFileContents(
          repoSlug,
          sourceCommit,
          context.filesChanged,
          settings.files?.maxFullFileSize || 51200,
        );
      }

      if (settings.repository?.enabled && sourceCommit) {
        context.repositoryContext = await this.getRepositoryContext(
          repoSlug,
          sourceCommit,
          settings.repository,
        );
      }

      if (settings.metadata?.includePreviousComments) {
        const comments = await this.bitbucket.getPullRequestComments(repoSlug, pullRequestId);
        context.previousComments = comments.map((c) => ({
          author: c.user?.display_name,
          content: c.content?.raw,
          inline: c.inline ? { file: c.inline.path, line: c.inline.to || c.inline.from } : null,
        }));
      }

      logger.info('Context gathered successfully', {
        repoSlug,
        pullRequestId,
        filesChanged: context.filesChanged?.length,
        diffSize: context.diff?.length,
        hasRepoContext: !!context.repositoryContext,
      });

      return context;
    } catch (error) {
      logger.error('Error gathering context', {
        repoSlug,
        pullRequestId,
        error: (error as Error).message,
      });
      throw error;
    }
  }

  /**
   * Get full file contents for changed files
   */
  async getFullFileContents(
    repoSlug: string,
    commit: string,
    filesChanged: FileChange[],
    maxFileSize: number,
  ): Promise<string | null> {
    const contents: string[] = [];

    for (const file of filesChanged) {
      try {
        if (file.status === 'removed') continue;

        const content = await this.bitbucket.getFileContent(repoSlug, commit, file.path);

        if (content && content.length <= maxFileSize) {
          contents.push(`\n### ${file.path}\n\`\`\`\n${content}\n\`\`\``);
        } else if (content) {
          logger.debug('Skipping large file', { file: file.path, size: content.length });
        }
      } catch (error) {
        logger.warn('Could not fetch file content', {
          file: file.path,
          error: (error as Error).message,
        });
      }
    }

    return contents.length > 0 ? contents.join('\n') : null;
  }

  /**
   * Get repository context (structure, key files)
   */
  async getRepositoryContext(
    repoSlug: string,
    commit: string,
    repoSettings: ContextSettings['repository'],
  ): Promise<string | null> {
    const contextParts: string[] = [];

    try {
      for (const filename of repoSettings?.includedFiles || []) {
        const content = await this.bitbucket.getFileContent(repoSlug, commit, filename);
        if (content) {
          contextParts.push(`### ${filename}\n\`\`\`\n${content.substring(0, 5000)}\n\`\`\``);
        }
      }

      const structure = await this.getDirectoryTree(repoSlug, commit, '', 2);
      if (structure) {
        contextParts.push(`### Repository Structure\n\`\`\`\n${structure}\n\`\`\``);
      }

      return contextParts.join('\n\n');
    } catch (error) {
      logger.warn('Could not gather repository context', { error: (error as Error).message });
      return null;
    }
  }

  /**
   * Get directory tree structure
   */
  async getDirectoryTree(
    repoSlug: string,
    commit: string,
    treePath: string,
    maxDepth: number,
    currentDepth = 0,
  ): Promise<string> {
    if (currentDepth >= maxDepth) return '';

    try {
      const items = await this.bitbucket.getRepositoryStructure(repoSlug, commit, treePath);
      const indent = '  '.repeat(currentDepth);
      const lines: string[] = [];

      for (const item of items.slice(0, 50)) {
        const itemPath = item.path;
        const name = itemPath.split('/').pop() || itemPath;

        if (item.type === 'commit_directory') {
          lines.push(`${indent}📁 ${name}/`);
          const subTree = await this.getDirectoryTree(
            repoSlug,
            commit,
            itemPath,
            maxDepth,
            currentDepth + 1,
          );
          if (subTree) lines.push(subTree);
        } else {
          lines.push(`${indent}📄 ${name}`);
        }
      }

      return lines.join('\n');
    } catch {
      return '';
    }
  }

  /**
   * Perform complete PR review with distributed locking
   */
  async reviewPullRequest(
    repoSlug: string,
    pullRequestId: number,
    redisClient: RedisClient | null = null,
  ): Promise<ReviewResult> {
    const startTime = Date.now();
    const lockKey = `review:${repoSlug}:${pullRequestId}`;

    logger.info('Starting PR review', { repoSlug, pullRequestId });

    const lock = redisClient ? getLock(redisClient) : null;

    const doReview = async (): Promise<ReviewResult> => {
      try {
        const alreadyReviewed = await this.bitbucket.hasBotCommented(
          repoSlug,
          pullRequestId,
          REVIEW_MARKER,
        );

        if (alreadyReviewed) {
          logger.info('PR already reviewed, skipping', { repoSlug, pullRequestId });
          return { skipped: true, reason: 'Already reviewed' };
        }

        const context = await this.gatherContext(repoSlug, pullRequestId);
        const review = await this.claude.reviewCode(context);

        let inlineCommentsPosted = 0;
        for (const comment of review.inlineComments || []) {
          try {
            const severityIcon = this.getSeverityIcon(comment.severity);
            const formattedComment = `${severityIcon} **${comment.severity}**\n\n${comment.comment}`;

            await this.bitbucket.postInlineComment(
              repoSlug,
              pullRequestId,
              comment.file,
              comment.line,
              formattedComment,
            );
            inlineCommentsPosted++;
          } catch (error) {
            logger.error('Failed to post inline comment', {
              file: comment.file,
              line: comment.line,
              error: (error as Error).message,
            });
          }
        }

        const summaryComment = this.formatSummaryComment(review.summary);
        await this.bitbucket.postComment(repoSlug, pullRequestId, summaryComment);

        const duration = Date.now() - startTime;

        logger.info('PR review completed', {
          repoSlug,
          pullRequestId,
          inlineComments: inlineCommentsPosted,
          recommendation: review.summary?.recommendation,
          durationMs: duration,
        });

        return {
          success: true,
          inlineComments: inlineCommentsPosted,
          recommendation: review.summary?.recommendation,
          duration,
        };
      } catch (error) {
        logger.error('PR review failed', {
          repoSlug,
          pullRequestId,
          error: (error as Error).message,
        });
        throw error;
      }
    };

    if (lock) {
      const lockOptions: LockOptions = { ttlMs: 120000, waitMs: 10000 };
      return lock.withLock(lockKey, doReview, lockOptions);
    } else {
      return doReview();
    }
  }

  /**
   * Get severity icon
   */
  getSeverityIcon(severity: Severity): string {
    return SEVERITY_ICONS[severity] || SEVERITY_ICONS.DEFAULT;
  }

  /**
   * Format summary comment
   */
  formatSummaryComment(summary: ReviewSummary): string {
    const lines: string[] = [
      REVIEW_MARKER,
      '',
      '## Overview',
      summary.overview || 'No overview provided',
      '',
    ];

    if (summary.criticalIssues?.length > 0) {
      lines.push('## 🚨 Critical Issues');
      summary.criticalIssues.forEach((issue) => lines.push(`- ${issue}`));
      lines.push('');
    }

    if (summary.suggestions?.length > 0) {
      lines.push('## 💡 Suggestions');
      summary.suggestions.forEach((suggestion) => lines.push(`- ${suggestion}`));
      lines.push('');
    }

    if (summary.positives?.length > 0) {
      lines.push('## ✅ Positive Feedback');
      summary.positives.forEach((positive) => lines.push(`- ${positive}`));
      lines.push('');
    }

    lines.push('## Recommendation');
    const recIcon =
      summary.recommendation === RECOMMENDATION.APPROVE
        ? '✅'
        : summary.recommendation === RECOMMENDATION.REQUEST_CHANGES
          ? '⚠️'
          : '💬';
    lines.push(`${recIcon} **${summary.recommendation || RECOMMENDATION.COMMENT}**`);

    lines.push('');
    lines.push('---');
    lines.push(
      '*This review was generated by AI. Please use your judgment when addressing feedback.*',
    );

    return lines.join('\n');
  }
}

export default ReviewService;

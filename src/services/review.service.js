const fs = require('fs').promises;
const path = require('path');
const logger = require('../utils/logger');
const BitbucketService = require('./bitbucket.service');
const ClaudeService = require('./claude.service');

class ReviewService {
  constructor() {
    this.bitbucket = new BitbucketService();
    this.claude = new ClaudeService();
    this.contextSettings = null;
  }

  /**
   * Load context settings
   */
  async loadContextSettings() {
    if (this.contextSettings) return this.contextSettings;

    try {
      const settingsPath = path.join(__dirname, '../../config/context-settings.json');
      const content = await fs.readFile(settingsPath, 'utf-8');
      this.contextSettings = JSON.parse(content);
      return this.contextSettings;
    } catch (error) {
      logger.error('Failed to load context settings', { error: error.message });
      // Return default settings
      return {
        repository: { enabled: true },
        pullRequest: { includeDiff: true, includeFullFileContent: true },
        metadata: { includePRDescription: true }
      };
    }
  }

  /**
   * Gather all context for PR review
   */
  async gatherContext(repoSlug, pullRequestId) {
    logger.info('Gathering context for PR review', { repoSlug, pullRequestId });

    const settings = await this.loadContextSettings();
    const context = {
      pullRequestId,
      repoSlug
    };

    try {
      // Get PR details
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

      // Get PR diff
      if (settings.pullRequest?.includeDiff) {
        context.diff = await this.bitbucket.getPullRequestDiff(repoSlug, pullRequestId);
      }

      // Get files changed
      const files = await this.bitbucket.getPullRequestFiles(repoSlug, pullRequestId);
      context.filesChanged = files.map(f => ({
        path: f.new?.path || f.old?.path,
        linesAdded: f.lines_added || 0,
        linesRemoved: f.lines_removed || 0,
        status: f.status
      }));

      // Get commit messages
      if (settings.pullRequest?.includeCommitMessages) {
        const commits = await this.bitbucket.getPullRequestCommits(repoSlug, pullRequestId);
        context.commitMessages = commits
          .slice(0, settings.pullRequest?.maxCommits || 10)
          .map(c => `${c.hash.substring(0, 7)}: ${c.message}`);
      }

      // Get full file contents if enabled
      if (settings.pullRequest?.includeFullFileContent && sourceCommit) {
        context.fullFileContents = await this.getFullFileContents(
          repoSlug, 
          sourceCommit, 
          context.filesChanged,
          settings.files?.maxFullFileSize || 51200
        );
      }

      // Get repository context
      if (settings.repository?.enabled && sourceCommit) {
        context.repositoryContext = await this.getRepositoryContext(
          repoSlug, 
          sourceCommit, 
          settings.repository
        );
      }

      // Get existing comments if enabled
      if (settings.metadata?.includePreviousComments) {
        const comments = await this.bitbucket.getPullRequestComments(repoSlug, pullRequestId);
        context.previousComments = comments.map(c => ({
          author: c.user?.display_name,
          content: c.content?.raw,
          inline: c.inline ? { file: c.inline.path, line: c.inline.to || c.inline.from } : null
        }));
      }

      logger.info('Context gathered successfully', {
        repoSlug,
        pullRequestId,
        filesChanged: context.filesChanged?.length,
        diffSize: context.diff?.length,
        hasRepoContext: !!context.repositoryContext
      });

      return context;

    } catch (error) {
      logger.error('Error gathering context', { 
        repoSlug, 
        pullRequestId, 
        error: error.message 
      });
      throw error;
    }
  }

  /**
   * Get full file contents for changed files
   */
  async getFullFileContents(repoSlug, commit, filesChanged, maxFileSize) {
    const contents = [];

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
        logger.warn('Could not fetch file content', { file: file.path, error: error.message });
      }
    }

    return contents.length > 0 ? contents.join('\n') : null;
  }

  /**
   * Get repository context (structure, key files)
   */
  async getRepositoryContext(repoSlug, commit, repoSettings) {
    const contextParts = [];

    try {
      // Get key files (README, package.json, etc.)
      for (const filename of repoSettings.includedFiles || []) {
        const content = await this.bitbucket.getFileContent(repoSlug, commit, filename);
        if (content) {
          contextParts.push(`### ${filename}\n\`\`\`\n${content.substring(0, 5000)}\n\`\`\``);
        }
      }

      // Get directory structure (limited depth)
      const structure = await this.getDirectoryTree(repoSlug, commit, '', 2);
      if (structure) {
        contextParts.push(`### Repository Structure\n\`\`\`\n${structure}\n\`\`\``);
      }

      return contextParts.join('\n\n');
    } catch (error) {
      logger.warn('Could not gather repository context', { error: error.message });
      return null;
    }
  }

  /**
   * Get directory tree structure
   */
  async getDirectoryTree(repoSlug, commit, path, maxDepth, currentDepth = 0) {
    if (currentDepth >= maxDepth) return '';

    try {
      const items = await this.bitbucket.getRepositoryStructure(repoSlug, commit, path);
      const indent = '  '.repeat(currentDepth);
      const lines = [];

      for (const item of items.slice(0, 50)) { // Limit items
        const itemPath = item.path;
        const name = itemPath.split('/').pop();

        if (item.type === 'commit_directory') {
          lines.push(`${indent}📁 ${name}/`);
          const subTree = await this.getDirectoryTree(repoSlug, commit, itemPath, maxDepth, currentDepth + 1);
          if (subTree) lines.push(subTree);
        } else {
          lines.push(`${indent}📄 ${name}`);
        }
      }

      return lines.join('\n');
    } catch (error) {
      return '';
    }
  }

  /**
   * Perform complete PR review
   */
  async reviewPullRequest(repoSlug, pullRequestId) {
    const startTime = Date.now();
    
    logger.info('Starting PR review', { repoSlug, pullRequestId });

    try {
      // Check if already reviewed
      const marker = '🤖 **AI Code Review**';
      const alreadyReviewed = await this.bitbucket.hasBotCommented(repoSlug, pullRequestId, marker);
      
      if (alreadyReviewed) {
        logger.info('PR already reviewed, skipping', { repoSlug, pullRequestId });
        return { skipped: true, reason: 'Already reviewed' };
      }

      // Gather context
      const context = await this.gatherContext(repoSlug, pullRequestId);

      // Get AI review
      const review = await this.claude.reviewCode(context);

      // Post inline comments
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
            formattedComment
          );
          inlineCommentsPosted++;
        } catch (error) {
          logger.error('Failed to post inline comment', { 
            file: comment.file, 
            line: comment.line,
            error: error.message 
          });
        }
      }

      // Post summary comment
      const summaryComment = this.formatSummaryComment(review.summary, marker);
      await this.bitbucket.postComment(repoSlug, pullRequestId, summaryComment);

      const duration = Date.now() - startTime;
      
      logger.info('PR review completed', { 
        repoSlug, 
        pullRequestId,
        inlineComments: inlineCommentsPosted,
        recommendation: review.summary?.recommendation,
        durationMs: duration
      });

      return {
        success: true,
        inlineComments: inlineCommentsPosted,
        recommendation: review.summary?.recommendation,
        duration
      };

    } catch (error) {
      logger.error('PR review failed', { 
        repoSlug, 
        pullRequestId, 
        error: error.message,
        stack: error.stack 
      });
      throw error;
    }
  }

  /**
   * Get severity icon
   */
  getSeverityIcon(severity) {
    const icons = {
      'CRITICAL': '🚨',
      'WARNING': '⚠️',
      'SUGGESTION': '💡',
      'GOOD': '✅'
    };
    return icons[severity] || '💬';
  }

  /**
   * Format summary comment
   */
  formatSummaryComment(summary, marker) {
    const lines = [
      marker,
      '',
      '## Overview',
      summary.overview || 'No overview provided',
      ''
    ];

    if (summary.criticalIssues?.length > 0) {
      lines.push('## 🚨 Critical Issues');
      summary.criticalIssues.forEach(issue => lines.push(`- ${issue}`));
      lines.push('');
    }

    if (summary.suggestions?.length > 0) {
      lines.push('## 💡 Suggestions');
      summary.suggestions.forEach(suggestion => lines.push(`- ${suggestion}`));
      lines.push('');
    }

    if (summary.positives?.length > 0) {
      lines.push('## ✅ Positive Feedback');
      summary.positives.forEach(positive => lines.push(`- ${positive}`));
      lines.push('');
    }

    lines.push('## Recommendation');
    const recIcon = summary.recommendation === 'APPROVE' ? '✅' : 
                    summary.recommendation === 'REQUEST_CHANGES' ? '⚠️' : '💬';
    lines.push(`${recIcon} **${summary.recommendation || 'COMMENT'}**`);
    
    lines.push('');
    lines.push('---');
    lines.push('*This review was generated by AI. Please use your judgment when addressing feedback.*');

    return lines.join('\n');
  }
}

module.exports = ReviewService;

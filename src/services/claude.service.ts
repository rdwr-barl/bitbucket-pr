import path from 'node:path';
import { CopilotClient, approveAll } from '@github/copilot-sdk';
import fs from 'node:fs/promises';
import { RECOMMENDATION } from '../constants';
import type {
  AIReview,
  ChecklistCategory,
  Recommendation,
  ReviewChecklist,
  ReviewContext,
} from '../types';
import logger from '../utils/logger';
import { retryWithBackoff } from '../utils/retry';

class ClaudeService {
  private model: string;
  private client: CopilotClient;

  constructor() {
    const githubToken = process.env.COPILOT_GITHUB_TOKEN || '';
    this.model = process.env.COPILOT_MODEL || 'claude-sonnet-4-20250514';

    if (!githubToken) {
      throw new Error('Missing COPILOT_GITHUB_TOKEN environment variable');
    }

    this.client = new CopilotClient({
      githubToken,
      autoStart: false,
    });

    logger.info('Claude service initialized', { model: this.model });
  }

  /**
   * Start the Copilot client (must be called before processing jobs)
   */
  async start(): Promise<void> {
    await this.client.start();
    logger.info('Copilot client started');
  }

  /**
   * Stop the Copilot client (call on graceful shutdown)
   */
  async stop(): Promise<void> {
    const errors = await this.client.stop();
    if (errors.length > 0) {
      logger.warn('Errors during Copilot client shutdown', {
        errors: errors.map((e) => e.message),
      });
    }
    logger.info('Copilot client stopped');
  }

  /**
   * Load review instructions from config file
   */
  async loadReviewInstructions(): Promise<string> {
    try {
      const instructionsPath = path.join(__dirname, '../../config/review-instructions.md');
      return await fs.readFile(instructionsPath, 'utf-8');
    } catch (error) {
      logger.error('Failed to load review instructions', { error: (error as Error).message });
      return 'Review this code for quality, security, and best practices.';
    }
  }

  /**
   * Load review checklist from config file
   */
  async loadReviewChecklist(): Promise<ReviewChecklist> {
    try {
      const checklistPath = path.join(__dirname, '../../config/review-checklist.json');
      const content = await fs.readFile(checklistPath, 'utf-8');
      return JSON.parse(content) as ReviewChecklist;
    } catch (error) {
      logger.error('Failed to load review checklist', { error: (error as Error).message });
      return { categories: [] };
    }
  }

  /**
   * Build the review prompt with all context
   */
  async buildReviewPrompt(context: ReviewContext): Promise<string> {
    const instructions = await this.loadReviewInstructions();
    const checklist = await this.loadReviewChecklist();

    const checklistText = this.formatChecklist(checklist);

    const prompt = `${instructions}

## Review Checklist
${checklistText}

## Pull Request Information
**Title:** ${context.prTitle || 'N/A'}
**Author:** ${context.prAuthor || 'N/A'}
**Description:**
${context.prDescription || 'No description provided'}

**Source Branch:** ${context.sourceBranch || 'N/A'}
**Target Branch:** ${context.targetBranch || 'N/A'}

## Repository Context
${context.repositoryContext || 'Repository context not available'}

## Files Changed (${context.filesChanged?.length || 0} files)
${context.filesChanged?.map((f) => `- ${f.path} (+${f.linesAdded} -${f.linesRemoved})`).join('\n') || 'No files changed'}

## Commit Messages
${context.commitMessages?.join('\n') || 'No commits'}

## Code Diff
\`\`\`diff
${context.diff || ''}
\`\`\`

${context.fullFileContents ? `## Full File Contents\n${context.fullFileContents}` : ''}

---

Please provide a thorough code review following the instructions and checklist above.

**Important: Be deterministic and consistent in your analysis. Keep your response concise and under 8000 tokens.**

**Your response must be in this exact JSON format:**

\`\`\`json
{
  "summary": {
    "overview": "Brief assessment of the PR (2-3 sentences)",
    "criticalIssues": ["List of must-fix problems"],
    "suggestions": ["List of nice-to-have improvements"],
    "positives": ["What was done well"],
    "recommendation": "${RECOMMENDATION.APPROVE}|${RECOMMENDATION.REQUEST_CHANGES}|${RECOMMENDATION.COMMENT}"
  },
  "inlineComments": [
    {
      "file": "path/to/file.js",
      "line": 42,
      "severity": "CRITICAL|WARNING|SUGGESTION|GOOD",
      "comment": "The comment text with specific feedback"
    }
  ]
}
\`\`\`

Be thorough but focus on the most important issues. Provide specific, actionable feedback.`;

    return prompt;
  }

  /**
   * Format checklist for AI consumption
   */
  formatChecklist(checklist: ReviewChecklist): string {
    if (!checklist.categories) return '';

    const enabledCategories = checklist.categories.filter((c: ChecklistCategory) => c.enabled);

    return enabledCategories
      .map((category: ChecklistCategory) => {
        const enabledChecks = category.checks.filter((c) => c.enabled);
        const checks = enabledChecks
          .map((check) => `  - [${check.severity.toUpperCase()}] ${check.description}`)
          .join('\n');

        return `**${category.name}** (${category.weight || 'standard'})\n${checks}`;
      })
      .join('\n\n');
  }

  /**
   * Review code with Copilot SDK
   */
  async reviewCode(context: ReviewContext): Promise<AIReview> {
    return retryWithBackoff(
      async () => {
        const prompt = await this.buildReviewPrompt(context);

        logger.info('Sending review request to Copilot', {
          model: this.model,
          prId: context.pullRequestId,
          contextSize: prompt.length,
        });

        const session = await this.client.createSession({
          model: this.model,
          onPermissionRequest: approveAll,
        });

        try {
          const response = await session.sendAndWait({ prompt }, 120000);
          const reviewText = response?.data.content || '';

          logger.info('Received review from Copilot', {
            prId: context.pullRequestId,
            responseLength: reviewText.length,
          });

          return this.parseReviewResponse(reviewText);
        } finally {
          await session.disconnect();
        }
      },
      {
        maxRetries: 2,
        initialDelay: 2000,
      },
    );
  }

  /**
   * Parse Claude's response and extract structured review
   */
  parseReviewResponse(text: string): AIReview {
    try {
      const jsonMatch = text.match(/```json\s*\n([\s\S]*?)\n```/);
      const jsonText = jsonMatch ? jsonMatch[1] : text;

      const review = JSON.parse(jsonText) as AIReview;

      if (!review.summary || !review.inlineComments) {
        throw new Error('Invalid review structure');
      }

      logger.debug('Successfully parsed review response', {
        inlineComments: review.inlineComments.length,
      });

      return review;
    } catch (error) {
      logger.error('Failed to parse review response', {
        error: (error as Error).message,
        response: text.substring(0, 500),
      });

      return {
        summary: {
          overview: text.substring(0, 500),
          criticalIssues: [],
          suggestions: [],
          positives: [],
          recommendation: RECOMMENDATION.COMMENT as Recommendation,
        },
        inlineComments: [],
      };
    }
  }
}

export default ClaudeService;

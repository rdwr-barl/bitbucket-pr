import path from 'path';
import Anthropic from '@anthropic-ai/sdk';
import fs from 'fs/promises';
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
  private apiKey: string;
  private model: string;
  private client: Anthropic;

  constructor() {
    this.apiKey = process.env.ANTHROPIC_API_KEY || '';
    this.model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514';

    if (!this.apiKey) {
      throw new Error('Missing ANTHROPIC_API_KEY environment variable');
    }

    this.client = new Anthropic({
      apiKey: this.apiKey,
    });

    logger.info('Claude service initialized', { model: this.model });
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
   * Review code with Claude AI
   */
  async reviewCode(context: ReviewContext): Promise<AIReview> {
    return retryWithBackoff(
      async () => {
        const prompt = await this.buildReviewPrompt(context);

        logger.info('Sending review request to Claude', {
          model: this.model,
          prId: context.pullRequestId,
          contextSize: prompt.length,
        });

        const response = await this.client.messages.create({
          model: this.model,
          max_tokens: 8000,
          temperature: 0.3,
          messages: [
            {
              role: 'user',
              content: prompt,
            },
          ],
        });

        const contentBlock = response.content[0];
        const reviewText = contentBlock.type === 'text' ? contentBlock.text : '';

        logger.info('Received review from Claude', {
          prId: context.pullRequestId,
          tokensUsed: response.usage.input_tokens + response.usage.output_tokens,
        });

        return this.parseReviewResponse(reviewText);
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

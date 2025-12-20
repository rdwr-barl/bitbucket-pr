const Anthropic = require('@anthropic-ai/sdk');
const fs = require('fs').promises;
const path = require('path');
const logger = require('../utils/logger');
const { retryWithBackoff } = require('../utils/retry');

class ClaudeService {
  constructor() {
    this.apiKey = process.env.ANTHROPIC_API_KEY;
    this.model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514';
    
    if (!this.apiKey) {
      throw new Error('Missing ANTHROPIC_API_KEY environment variable');
    }

    this.client = new Anthropic({
      apiKey: this.apiKey
    });

    logger.info('Claude service initialized', { model: this.model });
  }

  /**
   * Load review instructions from config file
   */
  async loadReviewInstructions() {
    try {
      const instructionsPath = path.join(__dirname, '../../config/review-instructions.md');
      return await fs.readFile(instructionsPath, 'utf-8');
    } catch (error) {
      logger.error('Failed to load review instructions', { error: error.message });
      return 'Review this code for quality, security, and best practices.';
    }
  }

  /**
   * Load review checklist from config file
   */
  async loadReviewChecklist() {
    try {
      const checklistPath = path.join(__dirname, '../../config/review-checklist.json');
      const content = await fs.readFile(checklistPath, 'utf-8');
      return JSON.parse(content);
    } catch (error) {
      logger.error('Failed to load review checklist', { error: error.message });
      return { categories: [] };
    }
  }

  /**
   * Build the review prompt with all context
   */
  async buildReviewPrompt(context) {
    const instructions = await this.loadReviewInstructions();
    const checklist = await this.loadReviewChecklist();

    // Format checklist for AI
    const checklistText = this.formatChecklist(checklist);

    const prompt = `${instructions}

## Review Checklist
${checklistText}

## Pull Request Information
**Title:** ${context.prTitle}
**Author:** ${context.prAuthor}
**Description:**
${context.prDescription || 'No description provided'}

**Source Branch:** ${context.sourceBranch}
**Target Branch:** ${context.targetBranch}

## Repository Context
${context.repositoryContext || 'Repository context not available'}

## Files Changed (${context.filesChanged?.length || 0} files)
${context.filesChanged?.map(f => `- ${f.path} (+${f.linesAdded} -${f.linesRemoved})`).join('\n') || 'No files changed'}

## Commit Messages
${context.commitMessages?.join('\n') || 'No commits'}

## Code Diff
\`\`\`diff
${context.diff}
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
    "recommendation": "APPROVE|REQUEST_CHANGES|COMMENT"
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
  formatChecklist(checklist) {
    if (!checklist.categories) return '';

    const enabledCategories = checklist.categories.filter(c => c.enabled);
    
    return enabledCategories.map(category => {
      const enabledChecks = category.checks.filter(c => c.enabled);
      const checks = enabledChecks.map(check => 
        `  - [${check.severity.toUpperCase()}] ${check.description}`
      ).join('\n');
      
      return `**${category.name}** (${category.weight})\n${checks}`;
    }).join('\n\n');
  }

  /**
   * Review code with Claude AI
   */
  async reviewCode(context) {
    return retryWithBackoff(async () => {
      const prompt = await this.buildReviewPrompt(context);

      logger.info('Sending review request to Claude', { 
        model: this.model,
        prId: context.pullRequestId,
        contextSize: prompt.length 
      });

      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: 8000,
        temperature: 0.3,
        messages: [
          {
            role: 'user',
            content: prompt
          }
        ]
      });

      const reviewText = response.content[0].text;
      
      logger.info('Received review from Claude', { 
        prId: context.pullRequestId,
        tokensUsed: response.usage.input_tokens + response.usage.output_tokens
      });

      return this.parseReviewResponse(reviewText);
    }, {
      maxRetries: 2,
      initialDelay: 2000
    });
  }

  /**
   * Parse Claude's response and extract structured review
   */
  parseReviewResponse(text) {
    try {
      // Extract JSON from markdown code block if present
      const jsonMatch = text.match(/```json\s*\n([\s\S]*?)\n```/);
      const jsonText = jsonMatch ? jsonMatch[1] : text;
      
      const review = JSON.parse(jsonText);
      
      // Validate structure
      if (!review.summary || !review.inlineComments) {
        throw new Error('Invalid review structure');
      }

      logger.debug('Successfully parsed review response', {
        inlineComments: review.inlineComments.length
      });

      return review;
    } catch (error) {
      logger.error('Failed to parse review response', { 
        error: error.message,
        response: text.substring(0, 500)
      });

      // Fallback: create basic review from text
      return {
        summary: {
          overview: text.substring(0, 500),
          criticalIssues: [],
          suggestions: [],
          positives: [],
          recommendation: 'COMMENT'
        },
        inlineComments: []
      };
    }
  }
}

module.exports = ClaudeService;

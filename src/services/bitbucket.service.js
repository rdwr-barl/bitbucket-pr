const axios = require('axios');
const logger = require('../utils/logger');
const { retryWithBackoff } = require('../utils/retry');

class BitbucketService {
  constructor() {
    this.baseUrl = 'https://api.bitbucket.org/2.0';
    this.workspace = process.env.BITBUCKET_WORKSPACE;
    this.username = process.env.BITBUCKET_USERNAME;
    this.token = process.env.BITBUCKET_TOKEN;

    if (!this.workspace || !this.username || !this.token) {
      throw new Error('Missing required Bitbucket credentials');
    }

    this.client = axios.create({
      baseURL: this.baseUrl,
      auth: {
        username: this.username,
        password: this.token
      },
      headers: {
        'Content-Type': 'application/json'
      }
    });

    logger.info('Bitbucket service initialized', { workspace: this.workspace });
  }

  /**
   * Get pull request details
   */
  async getPullRequest(repoSlug, pullRequestId) {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}`
      );
      logger.debug('Fetched PR details', { repoSlug, pullRequestId });
      return data;
    });
  }

  /**
   * Get pull request diff
   */
  async getPullRequestDiff(repoSlug, pullRequestId) {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/diff`,
        { responseType: 'text' }
      );
      logger.debug('Fetched PR diff', { repoSlug, pullRequestId });
      return data;
    });
  }

  /**
   * Get files changed in PR
   */
  async getPullRequestFiles(repoSlug, pullRequestId) {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/diffstat`
      );
      logger.debug('Fetched PR files', { repoSlug, pullRequestId, count: data.values?.length });
      return data.values || [];
    });
  }

  /**
   * Get file content from repository
   */
  async getFileContent(repoSlug, commit, filepath) {
    return retryWithBackoff(async () => {
      try {
        const { data } = await this.client.get(
          `/repositories/${this.workspace}/${repoSlug}/src/${commit}/${filepath}`,
          { responseType: 'text' }
        );
        return data;
      } catch (error) {
        if (error.response?.status === 404) {
          logger.warn('File not found', { repoSlug, commit, filepath });
          return null;
        }
        throw error;
      }
    });
  }

  /**
   * Get repository structure
   */
  async getRepositoryStructure(repoSlug, commit, path = '') {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get(
        `/repositories/${this.workspace}/${repoSlug}/src/${commit}/${path}`
      );
      return data.values || [];
    });
  }

  /**
   * Get commit messages for PR
   */
  async getPullRequestCommits(repoSlug, pullRequestId) {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/commits`
      );
      return data.values || [];
    });
  }

  /**
   * Get existing comments on PR
   */
  async getPullRequestComments(repoSlug, pullRequestId) {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/comments`
      );
      return data.values || [];
    });
  }

  /**
   * Post a general comment on PR
   */
  async postComment(repoSlug, pullRequestId, content) {
    return retryWithBackoff(async () => {
      const { data } = await this.client.post(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/comments`,
        { content: { raw: content } }
      );
      logger.info('Posted PR comment', { repoSlug, pullRequestId });
      return data;
    });
  }

  /**
   * Post an inline comment on specific line
   */
  async postInlineComment(repoSlug, pullRequestId, filepath, lineNumber, content, isOldFile = false) {
    return retryWithBackoff(async () => {
      const commentBody = {
        content: { raw: content },
        inline: {
          path: filepath
        }
      };

      // Use 'to' for new file lines, 'from' for old file lines (deletions)
      if (isOldFile) {
        commentBody.inline.from = lineNumber;
      } else {
        commentBody.inline.to = lineNumber;
      }

      const { data } = await this.client.post(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/comments`,
        commentBody
      );
      
      logger.info('Posted inline comment', { 
        repoSlug, 
        pullRequestId, 
        filepath, 
        line: lineNumber 
      });
      return data;
    });
  }

  /**
   * Check if bot has already commented to avoid duplicates
   */
  async hasBotCommented(repoSlug, pullRequestId, marker) {
    try {
      const comments = await this.getPullRequestComments(repoSlug, pullRequestId);
      const botComments = comments.filter(c => 
        c.user?.username === this.username && 
        c.content?.raw?.includes(marker)
      );
      return botComments.length > 0;
    } catch (error) {
      logger.warn('Error checking existing comments', { error: error.message });
      return false;
    }
  }
}

module.exports = BitbucketService;

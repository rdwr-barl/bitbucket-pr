import axios, { type AxiosInstance } from 'axios';
import { TIMEOUTS } from '../constants';
import type {
  BitbucketComment,
  BitbucketCommit,
  BitbucketFileDiff,
  BitbucketPullRequest,
  BitbucketRepositoryItem,
  BitbucketUser,
} from '../types';
import logger from '../utils/logger';
import { retryWithBackoff } from '../utils/retry';

class BitbucketService {
  private baseUrl: string;
  private workspace: string;
  private username: string;
  private token: string;
  private actualUsername: string | null;
  private client: AxiosInstance;

  constructor() {
    this.baseUrl = 'https://api.bitbucket.org/2.0';
    this.workspace = process.env.BITBUCKET_WORKSPACE || '';
    this.username = process.env.BITBUCKET_USERNAME || '';
    this.token = process.env.BITBUCKET_TOKEN || '';
    this.actualUsername = null;

    if (!this.workspace || !this.username || !this.token) {
      throw new Error('Missing required Bitbucket credentials');
    }

    this.client = axios.create({
      baseURL: this.baseUrl,
      auth: {
        username: this.username,
        password: this.token,
      },
      headers: {
        'Content-Type': 'application/json',
      },
      timeout: TIMEOUTS.BITBUCKET_API,
    });

    logger.info('Bitbucket service initialized', { workspace: this.workspace });
  }

  /**
   * Get the actual Bitbucket username (different from email used for auth)
   */
  async getActualUsername(): Promise<string | null> {
    if (this.actualUsername) {
      return this.actualUsername;
    }

    try {
      const { data } = await this.client.get<BitbucketUser>('/user');
      this.actualUsername = data.username || data.nickname || null;
      logger.debug('Fetched actual Bitbucket username', { username: this.actualUsername });
      return this.actualUsername;
    } catch (error) {
      logger.warn('Could not fetch Bitbucket username', { error: (error as Error).message });
      return null;
    }
  }

  /**
   * Get pull request details
   */
  async getPullRequest(repoSlug: string, pullRequestId: number): Promise<BitbucketPullRequest> {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get<BitbucketPullRequest>(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}`,
      );
      logger.debug('Fetched PR details', { repoSlug, pullRequestId });
      return data;
    });
  }

  /**
   * Get pull request diff
   */
  async getPullRequestDiff(repoSlug: string, pullRequestId: number): Promise<string> {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get<string>(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/diff`,
        { responseType: 'text' },
      );
      logger.debug('Fetched PR diff', { repoSlug, pullRequestId });
      return data;
    });
  }

  /**
   * Get files changed in PR
   */
  async getPullRequestFiles(repoSlug: string, pullRequestId: number): Promise<BitbucketFileDiff[]> {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get<{ values?: BitbucketFileDiff[] }>(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/diffstat`,
      );
      logger.debug('Fetched PR files', { repoSlug, pullRequestId, count: data.values?.length });
      return data.values || [];
    });
  }

  /**
   * Get file content from repository
   */
  async getFileContent(repoSlug: string, commit: string, filepath: string): Promise<string | null> {
    return retryWithBackoff(async () => {
      try {
        const { data } = await this.client.get<string>(
          `/repositories/${this.workspace}/${repoSlug}/src/${commit}/${filepath}`,
          { responseType: 'text' },
        );
        return data;
      } catch (error) {
        const axiosError = error as { response?: { status: number } };
        if (axiosError.response?.status === 404) {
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
  async getRepositoryStructure(
    repoSlug: string,
    commit: string,
    path = '',
  ): Promise<BitbucketRepositoryItem[]> {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get<{ values?: BitbucketRepositoryItem[] }>(
        `/repositories/${this.workspace}/${repoSlug}/src/${commit}/${path}`,
      );
      return data.values || [];
    });
  }

  /**
   * Get commit messages for PR
   */
  async getPullRequestCommits(repoSlug: string, pullRequestId: number): Promise<BitbucketCommit[]> {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get<{ values?: BitbucketCommit[] }>(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/commits`,
      );
      return data.values || [];
    });
  }

  /**
   * Get existing comments on PR
   */
  async getPullRequestComments(
    repoSlug: string,
    pullRequestId: number,
  ): Promise<BitbucketComment[]> {
    return retryWithBackoff(async () => {
      const { data } = await this.client.get<{ values?: BitbucketComment[] }>(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/comments`,
      );
      return data.values || [];
    });
  }

  /**
   * Post a general comment on PR
   */
  async postComment(
    repoSlug: string,
    pullRequestId: number,
    content: string,
  ): Promise<BitbucketComment> {
    return retryWithBackoff(async () => {
      const { data } = await this.client.post<BitbucketComment>(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/comments`,
        { content: { raw: content } },
      );
      logger.info('Posted PR comment', { repoSlug, pullRequestId });
      return data;
    });
  }

  /**
   * Post an inline comment on specific line
   */
  async postInlineComment(
    repoSlug: string,
    pullRequestId: number,
    filepath: string,
    lineNumber: number,
    content: string,
    isOldFile = false,
  ): Promise<BitbucketComment> {
    return retryWithBackoff(async () => {
      interface CommentBody {
        content: { raw: string };
        inline: { path: string; from?: number; to?: number };
      }

      const commentBody: CommentBody = {
        content: { raw: content },
        inline: {
          path: filepath,
        },
      };

      if (isOldFile) {
        commentBody.inline.from = lineNumber;
      } else {
        commentBody.inline.to = lineNumber;
      }

      const { data } = await this.client.post<BitbucketComment>(
        `/repositories/${this.workspace}/${repoSlug}/pullrequests/${pullRequestId}/comments`,
        commentBody,
      );

      logger.info('Posted inline comment', {
        repoSlug,
        pullRequestId,
        filepath,
        line: lineNumber,
      });
      return data;
    });
  }

  /**
   * Check if bot has already commented to avoid duplicates
   */
  async hasBotCommented(repoSlug: string, pullRequestId: number, marker: string): Promise<boolean> {
    try {
      const actualUsername = await this.getActualUsername();

      const comments = await this.getPullRequestComments(repoSlug, pullRequestId);
      const botComments = comments.filter((c) => {
        const commentUsername = c.user?.username || c.user?.nickname;
        const isBot = commentUsername === actualUsername || c.user?.account_id === actualUsername;
        const hasMarker = c.content?.raw?.includes(marker);
        return isBot && hasMarker;
      });

      logger.debug('Checked for existing bot comments', {
        repoSlug,
        pullRequestId,
        found: botComments.length > 0,
      });

      return botComments.length > 0;
    } catch (error) {
      logger.warn('Error checking existing comments', { error: (error as Error).message });
      return false;
    }
  }
}

export default BitbucketService;

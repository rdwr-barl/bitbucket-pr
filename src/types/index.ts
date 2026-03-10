import type { Queue as BullQueue, Job } from 'bull';
import type { NextFunction, Request, Response } from 'express';

// ============================================================================
// Environment Configuration
// ============================================================================

export interface EnvironmentConfig {
  BITBUCKET_WORKSPACE: string;
  BITBUCKET_USERNAME: string;
  BITBUCKET_TOKEN: string;
  COPILOT_GITHUB_TOKEN: string;
  COPILOT_MODEL?: string;
  WEBHOOK_SECRET?: string;
  MANUAL_REVIEW_API_KEY?: string;
  PORT?: string;
  NODE_ENV?: string;
  REDIS_HOST?: string;
  REDIS_PORT?: string;
  REDIS_PASSWORD?: string;
  QUEUE_CONCURRENCY?: string;
  QUEUE_MAX_RETRIES?: string;
  LOG_LEVEL?: string;
  TRUST_PROXY?: string;
}

// ============================================================================
// Bitbucket API Types
// ============================================================================

export interface BitbucketUser {
  username?: string;
  nickname?: string;
  display_name?: string;
  account_id?: string;
}

export interface BitbucketBranch {
  name: string;
}

export interface BitbucketCommit {
  hash: string;
  message: string;
}

export interface BitbucketPullRequest {
  id: number;
  title: string;
  description?: string;
  state: string;
  author?: BitbucketUser;
  source?: {
    branch?: BitbucketBranch;
    commit?: BitbucketCommit;
  };
  destination?: {
    branch?: BitbucketBranch;
  };
}

export interface BitbucketComment {
  id: number;
  user?: BitbucketUser;
  content?: {
    raw: string;
  };
  inline?: {
    path: string;
    from?: number;
    to?: number;
  };
}

export interface BitbucketFileDiff {
  new?: {
    path: string;
  };
  old?: {
    path: string;
  };
  lines_added?: number;
  lines_removed?: number;
  status: string;
}

export interface BitbucketRepositoryItem {
  path: string;
  type: 'commit_file' | 'commit_directory';
}

// ============================================================================
// Webhook Types
// ============================================================================

export interface WebhookPayload {
  pullrequest: BitbucketPullRequest;
  repository?: {
    name: string;
    workspace?: {
      slug: string;
    };
  };
}

export interface PRInfo {
  id: number;
  title: string;
  author?: string;
  state: string;
  repoSlug: string;
  workspace?: string;
  sourceBranch?: string;
  targetBranch?: string;
}

export interface WebhookRequest extends Request {
  rawBody?: string;
}

// ============================================================================
// Review Types
// ============================================================================

export type Severity = 'CRITICAL' | 'WARNING' | 'SUGGESTION' | 'GOOD';
export type Recommendation = 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT';

export interface InlineComment {
  file: string;
  line: number;
  severity: Severity;
  comment: string;
}

export interface ReviewSummary {
  overview: string;
  criticalIssues: string[];
  suggestions: string[];
  positives: string[];
  recommendation: Recommendation;
}

export interface AIReview {
  summary: ReviewSummary;
  inlineComments: InlineComment[];
}

export interface ReviewResult {
  success?: boolean;
  skipped?: boolean;
  reason?: string;
  inlineComments?: number;
  recommendation?: Recommendation;
  duration?: number;
}

// ============================================================================
// Context Types
// ============================================================================

export interface FileChange {
  path: string;
  linesAdded: number;
  linesRemoved: number;
  status: string;
}

export interface PreviousComment {
  author?: string;
  content?: string;
  inline?: {
    file: string;
    line?: number;
  } | null;
}

export interface ReviewContext {
  pullRequestId: number;
  repoSlug: string;
  prTitle?: string;
  prDescription?: string;
  prAuthor?: string;
  sourceBranch?: string;
  targetBranch?: string;
  diff?: string;
  filesChanged?: FileChange[];
  commitMessages?: string[];
  fullFileContents?: string | null;
  repositoryContext?: string | null;
  previousComments?: PreviousComment[];
}

// ============================================================================
// Context Settings Types
// ============================================================================

export interface RepositorySettings {
  enabled: boolean;
  description?: string;
  maxFilesToFetch?: number;
  maxFileSize?: number;
  includedFiles?: string[];
  includedDirectories?: string[];
  excludedPatterns?: string[];
}

export interface PullRequestSettings {
  includeDiff?: boolean;
  includeFullFileContent?: boolean;
  description?: string;
  maxDiffSize?: number;
  diffContextLines?: number;
  includeCommitMessages?: boolean;
  includeCommitHistory?: boolean;
  maxCommits?: number;
}

export interface FilesSettings {
  alwaysFetchFullFile?: boolean;
  description?: string;
  maxFullFileSize?: number;
  fetchSurroundingContext?: boolean;
  contextLinesBefore?: number;
  contextLinesAfter?: number;
}

export interface MetadataSettings {
  includePRDescription?: boolean;
  includePRTitle?: boolean;
  includePRAuthor?: boolean;
  includeTargetBranch?: boolean;
  includeSourceBranch?: boolean;
  includeReviewers?: boolean;
  includePreviousComments?: boolean;
  includeLinkedIssues?: boolean;
}

export interface ContextSettings {
  version?: string;
  description?: string;
  repository?: RepositorySettings;
  pullRequest?: PullRequestSettings;
  files?: FilesSettings;
  metadata?: MetadataSettings;
}

// ============================================================================
// Queue Types
// ============================================================================

export interface ReviewJobData {
  repoSlug: string;
  pullRequestId: number;
  event: string;
  prInfo: PRInfo | { id: number; repoSlug: string };
}

export type ReviewJob = Job<ReviewJobData>;
export type ReviewQueue = BullQueue<ReviewJobData>;

// ============================================================================
// Retry Types
// ============================================================================

export interface RetryOptions {
  maxRetries?: number;
  initialDelay?: number;
  maxDelay?: number;
  factor?: number;
  onRetry?: (attempt: number, error: Error) => Promise<void>;
}

export interface RetryableError extends Error {
  code?: string;
  response?: {
    status: number;
    headers?: {
      'retry-after'?: string;
    };
  };
}

// ============================================================================
// Lock Types
// ============================================================================

export interface LockOptions {
  ttlMs?: number;
  waitMs?: number;
}

export interface RedisClient {
  set: (key: string, value: string, ...args: (string | number)[]) => Promise<string | null>;
  eval: (script: string, numKeys: number, ...args: string[]) => Promise<number>;
  status?: string;
}

// ============================================================================
// Checklist Types
// ============================================================================

export interface ChecklistItem {
  id: string;
  description: string;
  enabled: boolean;
  severity: string;
}

export interface ChecklistCategory {
  name: string;
  enabled: boolean;
  weight?: string;
  checks: ChecklistItem[];
}

export interface ReviewChecklist {
  categories: ChecklistCategory[];
}

// ============================================================================
// Express Middleware Types
// ============================================================================

export type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

export interface HealthCheckResponse {
  status: 'ok' | 'degraded' | 'unhealthy';
  service: string;
  redis?: 'connected' | 'disconnected';
  timestamp?: string;
  error?: string;
}

export interface QueueStatusResponse {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
}

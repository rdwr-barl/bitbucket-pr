/**
 * Application constants - centralized magic strings and configuration
 */

import type { Recommendation, Severity } from './types';

// Review marker used to identify bot comments
export const REVIEW_MARKER = '🤖 **AI Code Review**';

// Queue names
export const QUEUE_NAMES = {
  PR_REVIEWS: 'pr-reviews',
} as const;

// Job names
export const JOB_NAMES = {
  REVIEW_PR: 'review-pr',
} as const;

// Comment severity levels
export const SEVERITY: Record<Severity, Severity> = {
  CRITICAL: 'CRITICAL',
  WARNING: 'WARNING',
  SUGGESTION: 'SUGGESTION',
  GOOD: 'GOOD',
} as const;

// Severity icons for display
export const SEVERITY_ICONS: Record<Severity | 'DEFAULT', string> = {
  CRITICAL: '🚨',
  WARNING: '⚠️',
  SUGGESTION: '💡',
  GOOD: '✅',
  DEFAULT: '💬',
} as const;

// AI recommendations
export const RECOMMENDATION: Record<Recommendation, Recommendation> = {
  APPROVE: 'APPROVE',
  REQUEST_CHANGES: 'REQUEST_CHANGES',
  COMMENT: 'COMMENT',
} as const;

// Webhook events that should trigger review
export const REVIEW_EVENTS: readonly string[] = [
  'pullrequest:created',
  'pullrequest:updated',
] as const;

// PR states to ignore
export const IGNORED_PR_STATES: readonly string[] = ['MERGED', 'DECLINED', 'SUPERSEDED'] as const;

// HTTP timeouts (in ms)
export const TIMEOUTS = {
  BITBUCKET_API: 30000,
  CLAUDE_API: 120000,
} as const;

// Rate limiting defaults
export const RATE_LIMITS = {
  WEBHOOK: {
    WINDOW_MS: 60000, // 1 minute
    MAX_REQUESTS: 100,
  },
  MANUAL_REVIEW: {
    WINDOW_MS: 60000,
    MAX_REQUESTS: 10,
  },
} as const;

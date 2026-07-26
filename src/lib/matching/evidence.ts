/**
 * FeeMatch Ops — Matching Evidence (Checkpoint 4B).
 *
 * Aggregates evidence from rule functions into positive and conflicting
 * evidence lists, and produces human-readable explanations.
 */
import type { MatchEvidence, MatchCandidate } from './types'

/**
 * Split evidence into positive and conflicting lists.
 */
export function splitEvidence(evidence: MatchEvidence[]): {
  positive: MatchEvidence[]
  conflicting: MatchEvidence[]
} {
  return {
    positive: evidence.filter(e => e.positive),
    conflicting: evidence.filter(e => !e.positive),
  }
}

/**
 * Compute the total score from a list of evidence.
 */
export function computeTotalScore(evidence: MatchEvidence[]): number {
  return evidence.reduce((sum, e) => sum + e.weight, 0)
}

/**
 * Generate a human-readable summary of the evidence for a candidate.
 */
export function summarizeEvidence(candidate: MatchCandidate): string {
  const parts: string[] = []
  if (candidate.positiveEvidence.length > 0) {
    parts.push(`Supporting evidence:`)
    for (const e of candidate.positiveEvidence.slice(0, 3)) {
      parts.push(`  • ${e.explanation}`)
    }
  }
  if (candidate.conflictingEvidence.length > 0) {
    parts.push(`Conflicting evidence:`)
    for (const e of candidate.conflictingEvidence.slice(0, 2)) {
      parts.push(`  • ${e.explanation}`)
    }
  }
  return parts.join('\n')
}

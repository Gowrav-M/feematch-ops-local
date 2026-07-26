/**
 * FeeMatch Ops — Confidence Bands (Checkpoint 4B).
 *
 * Classifies a candidate's confidence into one of 5 bands based on the
 * total score and the presence of strong positive or negative evidence.
 *
 * A score is a deterministic ranking score (weight sum), NOT a statistical
 * probability. Confidence bands are presented to users instead of percentages.
 *
 * Bands:
 *   - verified: strong positive signal present, no conflicts, score >= 800
 *   - high: score >= 500, no conflicts
 *   - medium: score >= 200, no strong conflicts
 *   - low: score > 0 but < 200, OR has weak conflicts
 *   - conflicting: has strong negative evidence OR net negative score
 */
import type { ConfidenceBand, MatchEvidence } from './types'

export function classifyConfidenceBand(
  totalScore: number,
  positiveEvidence: MatchEvidence[],
  conflictingEvidence: MatchEvidence[],
): ConfidenceBand {
  // Strong negative evidence → conflicting
  const hasStrongNegative = conflictingEvidence.some(
    e => e.signalCategory === 'negative' && e.weight <= -500,
  )
  if (hasStrongNegative || totalScore <= 0) {
    return 'conflicting'
  }

  // Strong positive evidence present
  const hasStrongPositive = positiveEvidence.some(
    e => e.signalCategory === 'strong' && e.weight >= 750,
  )
  if (hasStrongPositive && conflictingEvidence.length === 0 && totalScore >= 800) {
    return 'verified'
  }

  // High confidence
  if (totalScore >= 500 && conflictingEvidence.length === 0) {
    return 'high'
  }

  // Medium confidence
  if (totalScore >= 200) {
    return 'medium'
  }

  // Low confidence
  return 'low'
}

/**
 * Human-readable description of a confidence band.
 */
export function describeConfidenceBand(band: ConfidenceBand): string {
  switch (band) {
    case 'verified':
      return 'Verified — strong identifying signal present'
    case 'high':
      return 'High confidence — multiple supporting signals'
    case 'medium':
      return 'Medium confidence — some supporting signals'
    case 'low':
      return 'Low confidence — weak signals only, manual review recommended'
    case 'conflicting':
      return 'Conflicting evidence — manual review required'
  }
}

/**
 * FeeMatch Ops — Candidate Ranker (Checkpoint 4B).
 *
 * Ranks candidates by total score (descending), with ties preserved.
 * Retains at most MAX_CANDIDATES (10) candidates.
 *
 * Candidates with negative total scores (net conflicting evidence) are
 * excluded from the ranked list.
 */
import type { MatchCandidate } from './types'
import { MAX_CANDIDATES } from './candidate-generator'

/**
 * Rank candidates by total score (descending). Ties are preserved (same rank).
 * Returns at most MAX_CANDIDATES candidates.
 */
export function rankCandidates(candidates: MatchCandidate[]): MatchCandidate[] {
  // Filter out candidates with non-positive total score (net conflicting)
  const eligible = candidates.filter(c => c.totalScore > 0)

  // Sort by total score descending
  const sorted = eligible.sort((a, b) => b.totalScore - a.totalScore)

  // Assign ranks (ties get the same rank)
  let rank = 1
  let prevScore: number | null = null
  for (let i = 0; i < sorted.length; i++) {
    if (prevScore !== null && sorted[i].totalScore === prevScore) {
      // Tie — same rank as previous
      sorted[i].rank = sorted[i - 1].rank
    } else {
      sorted[i].rank = rank
    }
    prevScore = sorted[i].totalScore
    rank++
  }

  // Retain at most MAX_CANDIDATES
  return sorted.slice(0, MAX_CANDIDATES)
}

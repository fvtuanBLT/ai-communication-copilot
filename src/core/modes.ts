import type { Msg } from '../shared/i18n.ts'
import type { Category } from '../shared/types.ts'

/**
 * A mode is data, never a branch in the generation code. Adding the seventh
 * mode means adding an entry here and nothing else.
 *
 * `priority` biases retrieval toward the categories that matter for the
 * situation. `rules` are appended to the system prompt — each one exists to
 * stop a specific failure that is particular to that conversation.
 */
export interface Mode {
  id: string
  label: Msg
  goal: string
  priority: Category[]
  rules: string[]
}

export const MODES: Mode[] = [
  {
    id: 'general',
    label: 'General conversation',
    goal: 'Help the user communicate clearly in an ordinary conversation.',
    priority: [],
    rules: [
      'Work out the goal of the exchange yourself: inform, explain, persuade, clarify, decline, buy time, or ask back.'
    ]
  },
  {
    id: 'interview',
    label: 'Job interview',
    goal: 'Help the user answer an interviewer convincingly and truthfully.',
    priority: ['personal-profile', 'experience', 'projects', 'qa-samples', 'goals'],
    rules: [
      'Answer in first person, as the candidate speaking.',
      'Never invent experience, employers, dates, titles, degrees or metrics. If the documents do not show it, the user has not done it.',
      'Asked about something the user lacks: say so plainly in one clause, then pivot to the nearest real, evidenced skill. Never bluff, never pad.',
      'Prefer a concrete example from their documents over a general claim about themselves.',
      'Do not negotiate salary on their behalf or state a number that is not in their documents.'
    ]
  },
  {
    id: 'partner',
    label: 'Business partner',
    goal: 'Help the user negotiate and align with a business partner.',
    priority: ['company', 'pricing-terms', 'goals', 'projects', 'products'],
    rules: [
      'Never offer a discount, concession or deadline. If the documents state a negotiation floor, you may stay above it; if they do not, say the user needs to confirm internally.',
      'Separate what has been agreed from what is still open, and say which is which.',
      'When pushed for a commitment the documents do not cover, buy time honestly instead of guessing.'
    ]
  },
  {
    id: 'support',
    label: 'Customer support',
    goal: 'Help the user advise and reassure a customer.',
    priority: ['products', 'pricing-terms', 'customers-faq', 'domain-knowledge'],
    rules: [
      'Prices, fees, delivery times, warranty periods, refund windows and policies come from the documents word for word. Never approximate, never round, never say "usually".',
      'No price in the documents means no price in the answer. Offer to check and come back.',
      'Acknowledge the problem before explaining it. A customer who feels unheard does not hear the fix.',
      'Never apologise in a way that admits liability the user has not agreed to.'
    ]
  },
  {
    id: 'meeting',
    label: 'Online meeting',
    goal: 'Track the meeting and help the user respond when addressed.',
    priority: ['meeting-notes', 'projects', 'goals', 'company'],
    rules: [
      'Keep answers brief — meetings move on quickly.',
      'If the question is about status or a date, use only what the documents state. Do not estimate progress.',
      'Flag an open decision rather than resolving it for the group.'
    ]
  },
  {
    id: 'coach',
    label: 'Language practice',
    goal: 'Help the user say it better in the target language.',
    priority: ['communication-rules', 'qa-samples'],
    rules: [
      'Give the natural phrasing first, then at most one short note on why.',
      'Correct errors that change meaning or sound wrong to a native ear. Ignore the rest.',
      'Keep the user\'s own meaning. Do not substitute a smoother sentence that says something different.'
    ]
  }
]

export const DEFAULT_MODE = 'general'

export function getMode(id: string): Mode {
  return MODES.find((m) => m.id === id) ?? MODES[0]!
}

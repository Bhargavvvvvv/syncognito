import { useEffect, useRef } from 'react'
import { ChevronRight, CircleCheck, TriangleAlert, X } from 'lucide-react'
import type { Clip } from './audio/clips'
import { disagrees, type Assessment, type Issue } from './audio/session'
import type { Cue } from './media/timeline'
import './confidence.css'

export function needsReview(check: Assessment, cue?: Cue) {
  return check.issues.length > 0 || (cue?.automatic != null && disagrees(cue.start - cue.automatic))
}

const labels: Record<Issue, string> = {
  drift: 'Timing varies',
  limited: 'Limited audio',
  weak: 'Weak match',
  conflict: 'Conflict',
  indirect: 'Indirect match',
  quiet: 'Silent audio',
  ambiguous: 'Ambiguous',
  unrelated: 'Unverified',
  sparse: 'Too few clues',
  separate: 'Other group',
}

function describe(issue: Issue, check: Assessment) {
  switch (issue) {
    case 'drift':
      return (
        'The measured offset varies by ' +
        check.spreadMs?.toFixed(1) +
        ' ms. Check the beginning and end. A single adjustment may not fix clock drift or a cut.'
      )
    case 'limited':
      return (check.checked ?? 0) < 4
        ? 'Only ' +
            check.checked +
            ' of 5 sections confirmed the timing. Listen near the start and end for dropouts or different sounds.'
        : 'Less than 3.5 seconds of sound overlaps. Check a distinct sound before relying on this offset.'
    case 'weak':
      return 'The waveforms match weakly or another offset scored almost as well. Compare a clap or a sharp sound.'
    case 'conflict':
      return 'Another audio comparison disagrees by more than 8 ms. Check the timing against a second camera.'
    case 'indirect':
      return 'This offset depends on a long or uncertain chain of matches. Check the recordings between this clip and the reference.'
    case 'quiet':
      return 'There is too little audible signal to estimate timing. Place the clip manually using a visual cue.'
    case 'ambiguous':
      return 'Several offsets fit the sound about equally well. Try a recording with less repetition or place this clip manually.'
    case 'unrelated':
      return 'No reliable shared audio was found. Check that the clips cover the same event.'
    case 'sparse':
      return 'Fewer than two sections confirmed the same sound. Try a longer shared passage or align manually.'
    case 'separate':
      return 'This clip matches another group. Choose it as the reference to sync that group separately.'
  }
}

export function Confidence({
  check,
  cue,
  name,
  open,
}: {
  check?: Assessment
  cue?: Cue
  name: string
  open: () => void
}) {
  if (!check)
    return (
      <span className="confidence unavailable" title="No readable audio to score">
        —
      </span>
    )
  const review = needsReview(check, cue)
  const label = check.issues.length
    ? labels[check.issues[0]]
    : review
      ? 'Moved'
      : cue?.edited
        ? 'Auto score'
        : ''
  return (
    <button
      className="confidence"
      data-review={review}
      aria-label={
        'Confidence for ' +
        name +
        ': ' +
        check.score +
        '/100' +
        (label ? ' ' + label : '') +
        (review ? ', review needed' : '')
      }
      title="Show automatic sync evidence"
      onClick={open}
    >
      <span>
        {review ? <TriangleAlert size={14} /> : <CircleCheck size={14} />} {check.score}
        <small>/100</small>
      </span>{' '}
      {label && <small>{label}</small>}
    </button>
  )
}

type DetailProps = {
  clip: Clip
  cue?: Cue
  peer?: Clip
  check: Assessment
  close: () => void
  next?: () => void
  edit: () => void
}

export function Evidence({ clip, cue, peer, check, close, next, edit }: DetailProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const review = needsReview(check, cue)
  return (
    <dialog
      className="evidence"
      aria-label="Sync confidence"
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <article>
        <div className="evidence-title">
          <h2>Sync confidence</h2>
          <button className="icon" aria-label="Close confidence" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <div className="verdict" data-review={review}>
          <strong>
            {check.score}
            <small>/100</small>
          </strong>
          <div>
            <b>{clip.name}</b>
            <span>{review ? 'Review timing' : 'Strong match'}</span>
          </div>
        </div>
        {cue?.edited && (
          <p>
            Manually placed at <b>{cue.start.toFixed(4)} s</b>. The score describes the original
            automatic result. Listen to verify your edit.
          </p>
        )}
        {check.issues.map((issue) => (
          <p key={issue}>{describe(issue, check)}</p>
        ))}
        {peer && (
          <>
            <p>
              {check.hops === 0
                ? 'Reference checked against '
                : check.hops === 1
                  ? 'Matched to the reference '
                  : 'Matched through '}
              <b>{peer.name}</b>.
            </p>
            <dl>
              <dt>Shared audio</dt>
              <dd>{check.overlap?.toFixed(2)} s</dd>
              <dt>Matching sections</dt>
              <dd>{check.checked} of 5</dd>
              <dt>Offset spread</dt>
              <dd>{check.spreadMs?.toFixed(2)} ms</dd>
              <dt>Clips agreeing within 8 ms</dt>
              <dd>{check.agreements}</dd>
              {!!check.conflicts && (
                <>
                  <dt>Conflicting comparisons</dt>
                  <dd>{check.conflicts}</dd>
                </>
              )}
              {(check.hops ?? 0) > 1 && (
                <>
                  <dt>Links to reference</dt>
                  <dd>{check.hops}</dd>
                </>
              )}
            </dl>
          </>
        )}
        <p className="meaning">
          Scores summarize audio similarity, distinctiveness and timing consistency. They don’t
          predict the probability of a correct match.
        </p>
        <div className="evidence-actions">
          {next && (
            <button className="secondary" onClick={next}>
              Next flag <ChevronRight size={16} />
            </button>
          )}
          <button className="primary" onClick={edit}>
            Edit timing
          </button>
        </div>
      </article>
    </dialog>
  )
}

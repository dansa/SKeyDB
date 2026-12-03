import type {RichSegment} from '@/domain/rich-text'

const TRAILING_PUNCTUATION =
  /^[.,:;!?"\u2026\u3001\u3002\uFF01\uFF0C\uFF1A\uFF1B\uFF1F\p{Pe}\p{Pf}]+/u

function isReference(segment: RichSegment): boolean {
  return (
    segment.type === 'skill' ||
    segment.type === 'reference' ||
    segment.type === 'mechanic' ||
    segment.type === 'realm'
  )
}

export function attachReferencePunctuation(segments: RichSegment[]) {
  let attachedLength = 0
  return segments.map((segment, index) => {
    if (segment.type === 'text' && attachedLength) {
      const value = segment.value.slice(attachedLength)
      attachedLength = 0
      return {segment: {...segment, value}}
    }

    const next = segments.at(index + 1)
    const punctuation =
      isReference(segment) && next?.type === 'text'
        ? TRAILING_PUNCTUATION.exec(next.value)?.[0]
        : undefined
    attachedLength = punctuation?.length ?? 0
    return {segment, punctuation}
  })
}

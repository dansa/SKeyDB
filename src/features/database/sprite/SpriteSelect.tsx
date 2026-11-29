import type {ComponentProps} from 'react'

import {FaChevronDown} from 'react-icons/fa6'

export function SpriteSelect({
  wrapperClassName,
  ...props
}: ComponentProps<'select'> & {wrapperClassName?: string}) {
  return (
    <span
      className={wrapperClassName ? `sprite-select-wrap ${wrapperClassName}` : 'sprite-select-wrap'}
    >
      <select {...props} className='ui-compact-control ui-compact-control--field sprite-select' />
      <FaChevronDown aria-hidden='true' className='sprite-chevron' />
    </span>
  )
}

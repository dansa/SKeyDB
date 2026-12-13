import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router'
import {expect, it, vi} from 'vitest'

import {loadPublicWheelDetailById} from '@/domain/public-detail-record-adapters'
import {getWheelById} from '@/domain/wheels'

import {WheelDetailModal} from './WheelDetailModal'

it.each([
  ['wheel-0097', 'Snow', '20%', '14%'],
  ['wheel-0107', 'Undying Reign', '10%', '6%'],
])('keeps %s effect links at the selected Wheel level while open', async (id, label, e3, e1) => {
  const wheel = getWheelById(id)
  const fullData = await loadPublicWheelDetailById(id)
  if (!wheel || !fullData) throw new Error(`Missing Wheel ${id}`)
  render(
    <MemoryRouter>
      <WheelDetailModal fullData={fullData} onClose={vi.fn()} wheel={wheel} />
    </MemoryRouter>,
  )

  fireEvent.click(screen.getByRole('button', {name: 'Set Wheel to E3'}))
  fireEvent.click(await screen.findByRole('button', {name: label}))
  const effect = await screen.findByRole('dialog', {name: 'Database reference details'})
  await waitFor(() => {
    expect(effect).toHaveTextContent(e3)
  })
  fireEvent.click(screen.getByRole('button', {name: 'Set Wheel to E1'}))
  await waitFor(() => {
    expect(effect).toHaveTextContent(e1)
  })
})

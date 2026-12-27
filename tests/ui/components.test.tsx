import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { ChipStack } from '../../src/ui/ChipStack'
import { Avatar } from '../../src/ui/Avatar'
import { GoldButton } from '../../src/ui/GoldButton'

describe('ui components', () => {
  it('ChipStack renders 7 chips in fixed order', () => {
    render(<ChipStack />)
    const classes = screen.getAllByTestId('chip').map((c) => c.className.replace('chip ', ''))
    expect(classes).toEqual(['gold', 'red', 'gold', 'black', 'gold', 'red', 'gold'])
  })
  it('Avatar shows initial and palette color', () => {
    render(<Avatar initial="ד" colorIndex={1} />)
    const el = screen.getByText('ד')
    expect(el).toBeInTheDocument()
    expect(el.getAttribute('data-color')).toBe('#3e78c9')
  })
  it('Avatar gives nine players nine colours', () => {
    render(<>{Array.from({ length: 9 }, (_, i) => <Avatar key={i} initial={`${i}`} colorIndex={i} />)}</>)
    expect(new Set(Array.from({ length: 9 }, (_, i) => screen.getByText(`${i}`).dataset.color)).size).toBe(9)
  })
  it('GoldButton disabled sets aria-disabled and ignores clicks', () => {
    const fn = vi.fn()
    render(<GoldButton disabled onClick={fn}>המשך</GoldButton>)
    const b = screen.getByRole('button')
    expect(b).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(b)
    expect(fn).not.toHaveBeenCalled()
  })
  it('index.html is RTL Hebrew', () => {
    expect(readFileSync('index.html', 'utf8')).toMatch(/<html[^>]*dir="rtl"/)
  })
})

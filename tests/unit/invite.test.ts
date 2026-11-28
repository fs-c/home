import { describe, expect, it } from 'vitest'
import type { Backdrop, HomeDoc } from '../../src/model/types'
import { inviteAction, parseInvite } from '../../src/sync/invite'

const token = '0123456789abcdef0123456789abcdef'
const invite = { homeId: 'home-1234', token }

const blank = (): HomeDoc => ({ version: 2, name: 'My Home', floors: [{ id: 'f1', name: 'Ground', rooms: [] }], todos: [] })

describe('parseInvite', () => {
  it('reads a valid fragment and rejects anything else', () => {
    expect(parseInvite(`#join=home-1234.${token}`)).toEqual(invite)
    expect(parseInvite('#join=home-1234.nothex')).toBeNull()
    expect(parseInvite('')).toBeNull()
  })
})

describe('inviteAction', () => {
  it('joins straight away when the device has nothing to lose', () => {
    expect(inviteAction(invite, null, blank())).toBe('join')
  })

  it('asks first when the device has rooms', () => {
    const doc = blank()
    doc.floors[0].rooms.push({ id: 'r1', name: 'Kitchen', color: '#fff', points: [] })
    expect(inviteAction(invite, null, doc)).toBe('confirm')
  })

  it('asks first when the device has to-dos but no plan', () => {
    const doc = blank()
    doc.todos.push({ id: 't1', text: 'Buy bulbs', done: false, createdAt: 1 })
    expect(inviteAction(invite, null, doc)).toBe('confirm')
  })

  it('asks first when the device has an uploaded plan but no rooms yet', () => {
    const doc = blank()
    doc.floors[0].backdrop = { imageId: 'img' } as Backdrop
    expect(inviteAction(invite, null, doc)).toBe('confirm')
  })

  it('asks first when the device is in another shared home, even if it looks empty', () => {
    expect(inviteAction(invite, { homeId: 'other-home', token }, blank())).toBe('confirm')
  })

  it('recognises the home the device is already in', () => {
    expect(inviteAction(invite, invite, blank())).toBe('already-joined')
  })
})

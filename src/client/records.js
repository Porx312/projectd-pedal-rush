import { version } from '../game/balance.js'
export function dailyClock(now = Date.now) {
  let offset = 0
  return {
    sync(ms) {
      if (Number.isFinite(ms)) offset = ms - now()
    },
    today: () => new Date(now() + offset).toISOString().slice(0, 10),
  }
}
export function localRecords(load, save) {
  const key = (player, day) => player + version + '-' + day
  const memory = new Map()
  const best = (player, day) =>
    Math.max(memory.get(key(player, day)) || 0, load(key(player, day), 0))
  return {
    best,
    record(player, day, score) {
      const previous = best(player, day)
      if (score > previous) {
        memory.set(key(player, day), score)
        save(key(player, day), score)
      }
      return Math.max(previous, score)
    },
  }
}
// Each completed run has an opaque receipt. Never persist OAuth credentials.
export function submissions(send, onSaved) {
  const pending = new Map()
  async function submit(item) {
    if (item.busy) return
    item.busy = true
    try {
      const result = await send(item.body)
      onSaved(item.body.report.day, result.best)
      if (!result.queued) pending.delete(item.body.receipt)
      else {
        item.saved = true
        if (item.exiting) leave(item)
        for (const [id, older] of pending) {
          if (
            older !== item &&
            older.body.report.day === item.body.report.day &&
            older.body.report.score < item.body.report.score
          )
            pending.delete(id)
        }
      }
    } catch (e) {
      if ([400, 401, 403].includes(e.status)) pending.delete(item.body.receipt)
    } finally {
      item.busy = false
    }
  }
  function leave(item) {
    if (item.sending) return
    item.sending = true
    const { receipt, report } = item.body
    send({ receipt, day: report.day, action: 'leave' })
      .then(() => pending.delete(receipt))
      .catch(() => {
        item.sending = false
      })
  }
  function flush() {
    for (const item of pending.values()) {
      item.exiting = true
      if (item.saved) leave(item)
      else submit(item)
    }
  }
  return {
    save(body) {
      const receipt = crypto.randomUUID()
      const item = { body: { ...body, receipt } }
      pending.set(receipt, item)
      submit(item)
    },
    retry() {
      for (const item of pending.values()) if (!item.saved) submit(item)
    },
    flush,
  }
}

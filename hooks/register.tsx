// Tablero de consumo para Claude Code sobre Bedrock o API (sin plan Pro/Max).
// /consumo abre un panel en vivo. Cada sección aparece solo si hay datos reales:
// nada de "Uso del plan" cuando la cuenta no tiene límites de suscripción.
import type { Register } from 'claude-code'

const PANE = 'consumo'

type Tally = { input: number; output: number; cacheRead: number; cacheWrite: number; requests: number }

const emptyTally = (): Tally => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, requests: 0 })
const totalOf = (t: Tally) => t.input + t.output + t.cacheRead + t.cacheWrite

const fmt = (n: number) => {
  if (!Number.isFinite(n)) return '0'
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'k'
  return String(Math.round(n))
}

const fmtDuration = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (v: number) => String(v).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

const fmtReset = (resetsAt: string | undefined, now: number) => {
  if (!resetsAt) return ''
  const diff = Date.parse(resetsAt) - now
  if (!Number.isFinite(diff)) return ''
  if (diff <= 0) return 'se reinicia ya'
  const minutes = Math.ceil(diff / 60_000)
  if (minutes < 60) return `se reinicia en ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `se reinicia en ${hours} h ${minutes % 60} min`
  return `se reinicia en ${Math.floor(hours / 24)} d ${hours % 24} h`
}

const limitLabel = (kind: string) => {
  const k = kind.toLowerCase()
  if (k.includes('five') || k.includes('5h') || k.includes('session')) return 'Ventana de 5 horas'
  if (k.includes('seven') || k.includes('week') || k.includes('7d')) return 'Semanal'
  if (k.includes('spend')) return 'Límite de gasto'
  return kind
}

// "global.anthropic.claude-sonnet-5-5" -> "sonnet-5-5"
const shortModel = (id: string) =>
  id
    .replace(/^(global|us|eu|apac)\./, '')
    .replace(/^anthropic\./, '')
    .replace(/^claude-/, '')
    .replace(/-\d{8}.*$/, '')
    .replace(/-v\d+:\d+$/, '')

const bar = (percent: number, width: number) => {
  const p = Math.min(100, Math.max(0, Number(percent) || 0))
  const filled = Math.round((p / 100) * width)
  return '█'.repeat(filled) + '░'.repeat(width - filled)
}

const colorFor = (percent: number) => (percent >= 90 ? 'red' : percent >= 70 ? 'yellow' : 'green')

let isOpen = false

const redraw = ($: { ui: { invalidate: (component: 'ui.render') => unknown } }) => {
  if (isOpen) $.ui.invalidate('ui.render')
}

export const register: Register = on => {
  let main = emptyTally()
  let sub = emptyTally()
  let last: (Tally & { model: string }) | null = null
  const byModel = new Map<string, number>()
  const byTool = new Map<string, number>()
  let subToolCalls = 0

  const reset = () => {
    main = emptyTally()
    sub = emptyTally()
    last = null
    byModel.clear()
    byTool.clear()
    subToolCalls = 0
  }

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'consumo',
      description: 'Abre o cierra el tablero de consumo de la sesión',
      immediate: true,
    })
    // Solo el tiempo de sesión necesita el reloj; el resto redibuja por evento
    $.clock.every(1000, () => redraw($))
    return next(e)
  })

  on('command.run', { command: 'consumo' }, async $ => {
    if (isOpen) {
      await $.ui.close({ id: PANE })
      isOpen = false
      return {}
    }
    const placed = await $.ui.open({ id: PANE, title: 'Consumo', closeOnEscape: true, columns: 46 })
    isOpen = true
    if (placed && placed.isPlaced === false) {
      $.ui.toast('El tablero espera una terminal más ancha')
    }
    return {}
  })

  on('ui.close', async ($, e, next) => {
    if (e.id === PANE) isOpen = false
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    byTool.set(e.tool, (byTool.get(e.tool) ?? 0) + 1)
    if (e.agentId) subToolCalls += 1
    redraw($)
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const result = yield* next(e)
    const usage = result && result.usage
    if (usage) {
      const tally = e.agentId ? sub : main
      const input = usage.input_tokens ?? 0
      const output = usage.output_tokens ?? 0
      const cacheRead = usage.cache_read_input_tokens ?? 0
      const cacheWrite = usage.cache_creation_input_tokens ?? 0
      tally.input += input
      tally.output += output
      tally.cacheRead += cacheRead
      tally.cacheWrite += cacheWrite
      tally.requests += 1
      const model = shortModel(usage.model ?? e.model ?? 'desconocido')
      byModel.set(model, (byModel.get(model) ?? 0) + input + output + cacheRead + cacheWrite)
      if (!e.agentId) last = { input, output, cacheRead, cacheWrite, requests: 1, model }
      redraw($)
    }
    return result
  })

  on('session.measure', async ($, e, next) => {
    redraw($)
    return next(e)
  })

  // /clear o reanudar: el tablero empieza de cero
  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear' || e.reason === 'resume') reset()
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const columns = Math.max(28, e.props?.bodyColumns ?? 42)
    const barWidth = Math.max(10, Math.min(24, columns - 14))
    const now = Date.now()

    let usage: Awaited<ReturnType<typeof $.session.usage>> | null = null
    try {
      usage = await $.session.usage()
    } catch {
      usage = null
    }

    const rows: unknown[] = []
    const title = (t: string) => rows.push(<Text bold>{t}</Text>)
    const line = (t: string) => rows.push(<Text wrap="truncate-end">{t}</Text>)
    const dim = (t: string) => rows.push(<Text dimColor wrap="truncate-end">{t}</Text>)
    const gap = () => rows.push(<Text> </Text>)
    const meter = (percent: number) =>
      rows.push(
        <Box flexDirection="row" columnGap={1}>
          <Text color={colorFor(percent)}>{bar(percent, barWidth)}</Text>
          <Text>{`${percent}%`}</Text>
        </Box>,
      )

    // Contexto
    const context = usage?.context
    if (context && typeof context.percent === 'number') {
      title('Contexto')
      meter(Math.round(context.percent))
      dim(`${fmt(context.tokens ?? 0)} de ${fmt(context.window)} tokens`)
      gap()
    }

    // Sesión: totales reales por tipo de token
    const all = {
      input: main.input + sub.input,
      output: main.output + sub.output,
      cacheRead: main.cacheRead + sub.cacheRead,
      cacheWrite: main.cacheWrite + sub.cacheWrite,
      requests: main.requests + sub.requests,
    }
    title('Sesión')
    if (all.requests === 0) {
      dim('Todavía no hay pedidos al modelo')
    } else {
      const usd = usage?.cost?.usd
      if (typeof usd === 'number' && usd > 0) line(`Costo estimado   US$ ${usd.toFixed(2)}`)
      line(`Pedidos          ${all.requests}`)
      line(`Entrada nueva    ${fmt(all.input + all.cacheWrite)}`)
      line(`Salida           ${fmt(all.output)}`)
      const readable = all.input + all.cacheRead + all.cacheWrite
      if (readable > 0) line(`Caché leída      ${fmt(all.cacheRead)} (${Math.round((all.cacheRead / readable) * 100)}%)`)
    }
    const start = usage?.startedAt
    if (typeof start === 'number') line(`Tiempo           ${fmtDuration(now - start)}`)
    gap()

    // Último pedido de la conversación principal
    if (last) {
      title('Último pedido')
      line(`${last.model}  ${fmt(totalOf(last))} tokens`)
      dim(`entrada ${fmt(last.input)}  salida ${fmt(last.output)}`)
      dim(`caché leída ${fmt(last.cacheRead)}  escrita ${fmt(last.cacheWrite)}`)
      gap()
    }

    // Reparto por modelo y por agente: solo si hay más de un modelo o subagentes
    if (byModel.size > 1 || sub.requests > 0) {
      title('Reparto')
      for (const [model, tokens] of [...byModel.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)) {
        line(`${model}  ${fmt(tokens)}`)
      }
      if (sub.requests > 0) {
        dim(`principal ${fmt(totalOf(main))} (${main.requests})`)
        dim(`subagentes ${fmt(totalOf(sub))} (${sub.requests})`)
      }
      gap()
    }

    // Herramientas
    const calls = [...byTool.values()].reduce((a, b) => a + b, 0)
    if (calls > 0) {
      title('Herramientas')
      line(subToolCalls > 0 ? `${calls} llamadas (${subToolCalls} en subagentes)` : `${calls} llamadas`)
      dim(
        [...byTool.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([tool, n]) => `${tool} ${n}`)
          .join('  '),
      )
      gap()
    }

    // Límites del plan: solo existen con suscripción; con Bedrock no se dibuja
    const limits = usage?.rateLimits ?? []
    if (limits.length > 0) {
      title('Límites del plan')
      for (const limit of limits) {
        line(limitLabel(limit.kind))
        meter(Math.round(limit.percentUsed))
        const reset = fmtReset(limit.resetsAt, now)
        if (reset) dim(reset)
      }
    }

    return <Box flexDirection="column" width={columns}>{rows}</Box>
  })
}

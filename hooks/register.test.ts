import { expect, test } from 'claude-code/testing'

const SURFACES = ['terminal', 'desktop'] as const

for (const surface of SURFACES) {
  test(`panel vacío sin secciones inexistentes en ${surface}`, async $ => {
    const ui = await $.ui.mount({
      plugin: 'consumo-bedrock',
      surface,
      component: 'Pane',
      requestId: 'consumo',
      props: { bodyColumns: 44 },
    } as never)

    const empty = await ui.findAll({ type: 'Text', text: 'Todavía no hay pedidos' })
    expect(empty.length).toBe(1)

    // Sin suscripción no existen límites de plan ni secciones numeradas
    expect((await ui.findAll({ type: 'Text', text: 'Límites del plan' })).length).toBe(0)
    expect((await ui.findAll({ type: 'Text', text: /^\d\. / })).length).toBe(0)

    await ui.unmount()
  })
}

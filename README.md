# consumo-bedrock

Tablero de consumo en vivo para Claude Code cuando se usa Bedrock o la API directa, es decir, sin plan Pro/Max. Cada sección aparece solo si tiene datos reales: no hay títulos vacíos ni barras de "uso del plan" que nunca se llenan.

## Resumen ejecutivo

La versión pública `tablero-consumo` asume una suscripción y dibuja secciones numeradas aunque no existan datos. Con Bedrock, la API documenta que los límites de plan (`rateLimits`) vienen vacíos, por lo que esa sección jamás muestra algo. Este mod parte de esa realidad y agrega lo que sí sirve en un entorno con subagentes: reparto por modelo, principal contra subagentes y herramientas más usadas.

## Requisitos

- Claude Code con soporte de mods (hooks de función con `ui.render`, versión 2.1.291 o superior verificada).
- Terminal de al menos 46 columnas para el panel.
- No requiere red, credenciales ni dependencias externas.

## Instalación

Desde este repositorio, que también funciona como marketplace:

```
claude plugin marketplace add matias00allende/consumo-bedrock
claude plugin install consumo-bedrock@consumo-bedrock
```

Para desarrollo local, sin instalar:

```
claude --plugin-dir <ruta-del-repositorio>
```

## Uso

- `/consumo` abre el panel. El mismo comando o `Esc` lo cierra.
- El panel se redibuja con cada pedido al modelo, llamada a herramienta y cambio de contexto, y cada segundo para el tiempo de sesión.

## Secciones

| Sección | Fuente | Cuándo aparece |
|---|---|---|
| Contexto | `$.session.usage().context` | Tras la primera respuesta del modelo |
| Sesión | evento `turn.step` y `usage().cost` | Siempre; el costo solo si es mayor que 0 |
| Último pedido | `turn.step` (solo conversación principal) | Tras el primer pedido |
| Reparto | `turn.step` por modelo y por agente | Con más de un modelo o con subagentes |
| Herramientas | `tool.call` | Tras la primera llamada |
| Límites del plan | `usage().rateLimits` | Solo con suscripción; con Bedrock queda oculta |

## Arquitectura

Un único módulo, `hooks/register.tsx`, con estado en memoria:

| Evento | Qué hace |
|---|---|
| `session.start` | Registra `/consumo` y un reloj de 1 s |
| `command.run` (`consumo`) | Abre o cierra el panel |
| `ui.close` | Marca el panel como cerrado |
| `tool.call` | Cuenta herramientas, distingue subagentes por `agentId` |
| `turn.step` | Acumula tokens por tipo, por modelo y por agente |
| `session.measure` | Redibuja cuando cambian contexto o costo |
| `session.end` | Reinicia contadores en `clear` y `resume` |
| `ui.render` (`Pane`) | Dibuja el panel |

El módulo solo llama a `$.clock`, `$.command`, `$.session.usage`, `$.ui`. No usa red, disco ni procesos.

## Notas operativas

- Los contadores viven en memoria: se reinician con `/clear`, al reanudar y al recargar el mod.
- "Entrada nueva" suma entrada sin caché y caché escrita; "Caché leída" va aparte con su porcentaje.
- El costo es el que calcula Claude Code por sesión, no la factura del proveedor.
- No hay costo desglosado por modelo: la API entrega solo el total de la sesión.

## Pruebas

```
claude plugin validate .
claude plugin test .
```

Las pruebas montan el panel vacío en terminal y escritorio y verifican que no aparezcan secciones inexistentes.

## Solución de problemas

| Síntoma | Causa | Solución |
|---|---|---|
| `/consumo` no existe | Mod no cargado | Instalar o usar `--plugin-dir`; luego `/reload-plugins` |
| El panel no abre y aparece un aviso | Terminal angosta | Ensanchar a 46 columnas o más |
| `/consumo` duplicado | Otro mod registra el mismo comando | Desinstalar `tablero-consumo` |
| "Contexto" no aparece | Aún no hay respuesta del modelo | Enviar un mensaje |
| Contadores en cero tras editar el mod | Recarga en caliente | Esperado: el estado es en memoria |

## Estructura del repositorio

```
.claude-plugin/plugin.json        manifiesto del plugin
.claude-plugin/marketplace.json   catálogo (un solo plugin)
hooks/hooks.json                  declara el módulo
hooks/register.tsx                lógica y panel
hooks/register.test.ts            pruebas
LICENSE                           MIT
```

El motor genera `.claude-plugin/types/` y `tsconfig.json` al cargar el mod; ambos están en `.gitignore`.

## Seguridad

Sin acceso a red, sistema de archivos ni procesos. No lee ni almacena el contenido de los mensajes: solo cuenta tokens y llamadas.

## Mejoras previstas

- Persistir contadores entre recargas.
- Desglose de costo por modelo si la API lo expone.
- Banda compacta sobre el prompt como alternativa al panel.

## Licencia

MIT. Ver [LICENSE](LICENSE).

## Autor

Matías Allende
[LinkedIn](https://www.linkedin.com/in/matiasallende/) · [GitHub](https://github.com/matias00allende)

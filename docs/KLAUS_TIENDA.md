# Tienda de Klaus

Los alumnos gastan sus **puntos del ranking** en cajas de skins de Klaus, en `/klaus#tienda`. Desde «Mi espacio» se llega por la pestaña «Klaus y skins» y por el menú de la cuenta.

> **Gastar no cambia el ranking:** el ranking suma los puntos de la semana a partir del registro de progreso, y la tienda lleva su propio monedero, así que tu puesto y tus puntos de la semana no se mueven.

## Cajas (`shared/klaus-shop.ts`, `SHOP_BOXES`)

| Caja | Precio | Qué trae |
|---|---|---|
| Básica (*Grundkiste*) | 300 | común 70 % · rara 30 % |
| Media (*Mittelkiste*) | 900 | épica segura |
| Top (*Topkiste*) | 2400 | legendaria segura |
| Aleatoria (*Glückskiste*) | 600 | común 45 % · rara 28 % · épica 17 % · legendaria 8 % · **mítica 2 %** |

- **Cada caja trae un Klaus que aún no tienes.** Las exclusivas de evento (Adventskalender) nunca salen.
- **Cajas de rareza garantizada (básica, media, top):** si de una rareza ya lo tienes todo, su probabilidad se reparte entre las demás de la caja. Las probabilidades que ve el alumno son las reales en ese momento.
- **Caja aleatoria:** la rareza se sortea **siempre** con las probabilidades fijas (45/28/17/8/2), tengas lo que tengas, como un «star drop».
  - Si sale una rareza que ya tienes completa, no hay Klaus y **se devuelven 300 puntos** (la mitad).
  - Así nunca sale más a cuenta que la media o la top: quien ya tiene todas las comunes y raras paga de media más de 1.400 puntos por cada épica o mejor.
  - Hay un test que lo comprueba.
- **Una caja que ya no puede darte nada no se vende** («Ya los tienes todos»): nunca se cobra una caja vacía.
- **Las míticas solo salen en la Caja aleatoria.** La lootbox de premio y las doradas del Adventskalender siguen como antes, pero ya sin míticas. Si solo te faltan míticas, esas cajas no se gastan y te remiten a la Caja aleatoria.
- **El 1.º del ranking semanal sigue recibiendo su lootbox** (una por semana ganada).
  - Si una lootbox de premio ya no te puede dar nada (solo te faltan míticas), al entrar en `/klaus` se cambia por **600 puntos** de la tienda (lo que cuesta una Caja aleatoria) y se avisa.
  - Así el premio nunca se queda en una caja que no se puede abrir.

### Caja aleatoria («star drop»)

El servidor decide la rareza y el Klaus al comprar. El cliente solo lo anima:
- El cofre empieza en «Común».
- Cada toque (o Intro/Espacio) sube un peldaño: ¡Rara! → ¡Épica! → ¡LEGENDARIA! → ¡¡MÍTICA!!, cambiando de color y temblando más.
- Al llegar a la rareza que salió, el siguiente toque abre el cofre. El botón dice siempre «Toca», para no adelantar si quedan peldaños.
- Con los efectos apagados o con «reducir movimiento», se ve el resultado directamente.

## Monedero (`server/klaus-shop.ts`)

- `Account.shop = { credited, spent, history, nonces }`, guardado en `accounts.json` (y en la copia de Supabase).
- `credited[semana ISO]` es el **máximo** de puntos visto de esa semana. Solo sube: cuando los eventos de más de 180 días caducan, lo ya anotado se conserva.
- Se pone al día al abrir la tienda y al comprar.
- Además, justo antes de que el registro de progreso descarte eventos (180 días, o el tope de 200.000 eventos), `creditBeforePrune` anota el total completo de esas semanas en el monedero de cada cuenta (`ProgressLog` con `beforePrune`, en `server/index.ts`).
  - Así no se pierden puntos aunque el alumno no visite la tienda en meses.
  - Solo recorre las semanas más viejas y escribe en disco cuando algo cambia (en la práctica, una vez por semana).
- **Saldo = suma de `credited` − `spent`.**
- Cuentan todos los puntos que aún estaban en el registro (180 días) cuando se abrió la tienda por primera vez.

## Compra (`POST /api/account/klaus/buy` con `{ box, nonce }`)

- **Igual que el resto de la cuenta:** sesión de alumno, y JSON del mismo origen o la cabecera `X-Student-Session` (CSRF).
- **Todo es síncrono entre la comprobación y el cobro** (sin `await`): dos clics a la vez no pueden gastar el mismo saldo. La tirada usa `crypto.randomInt`.
- **`nonce` identifica un clic.** Si la respuesta se pierde, el cliente reintenta una vez con el mismo id y el servidor devuelve la misma skin sin cobrar otra vez. Se guardan los 20 últimos.
- **Errores:**
  - 400: caja desconocida.
  - 402: faltan puntos (dice cuántos).
  - 409: ya tienes todo lo de esa caja.
- **Caja aleatoria con una rareza completa:** responde 200 con `skin: null`, la rareza y `refund: 300`. El historial la guarda como «repetida (devuelto)».
- **Respuesta:** la colección, la skin, su rareza y la tienda actualizada (saldo, probabilidades e historial de las 10 últimas compras).
- **`GET /api/account/klaus/shop`:** saldo, ganado, gastado, las cajas con su disponibilidad y probabilidades, y el historial.

## Para ajustar

Precios y probabilidades están en `SHOP_BOXES`. Los tests (`tests/klaus-shop.test.ts`) comprueban que las probabilidades de cada caja suman 100 % y las garantías de rareza; si cambian los precios, hay que actualizar el test de la lista de cajas.

Referencia de ritmo: el tope diario es de 200 puntos.
- Un alumno muy constante (unos 100 al día) se compra una básica cada 3 días y una top al mes.

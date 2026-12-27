// Cuts the live connection of a page and brings it back.
import type { Page, WebSocketRoute } from 'playwright';

// Call before the page connects.
export async function cuttableConnection(page: Page) {
  let down = false;
  let open: WebSocketRoute | undefined;
  // An attempt made while the connection is down stays open until it is back. Closing it instead reports no error
  // to the client, which would then wait 20 seconds before it tries again.
  let held: WebSocketRoute | undefined;
  const connect = (route: WebSocketRoute) => {
    route.connectToServer();
    open = route;
  };
  await page.routeWebSocket(/\/socket\.io\//, (route) => {
    if (down) held = route;
    else connect(route);
  });
  return {
    async cut() {
      down = true;
      await open!.close();
    },
    restore() {
      down = false;
      if (held) connect(held);
      held = undefined;
    },
  };
}

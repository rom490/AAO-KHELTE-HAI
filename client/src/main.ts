import { PROTOCOL_VERSION, TEAM_SIZE } from "@game/shared";

document.querySelector("#app")!.textContent =
  `Client ready: protocol ${PROTOCOL_VERSION}, ${TEAM_SIZE}v${TEAM_SIZE}`;

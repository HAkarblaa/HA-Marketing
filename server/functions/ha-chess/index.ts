import { gameHandler } from "../_shared/games.ts";
Deno.serve(gameHandler("chess"));

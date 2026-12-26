import { DUPLICADO, SIN_BASE_DE_DATOS, aParticipante, error, leerCuerpo } from "@/lib/api";
import {
  ESTILOS_POR_DEFECTO,
  NOMBRE_SALA_POR_DEFECTO,
  generarCodigo,
  generarToken,
  hashToken,
  limpiarTexto,
} from "@/lib/sala";
import { limpiarFotosDeSalasTerminadas } from "@/lib/fotos-servidor";
import { supabaseServidor } from "@/lib/supabase-servidor";
import { after } from "next/server";
import type { RespuestaEntrada } from "@/lib/tipos";

/** HU1: crea una sala y deja a quien la crea como anfitrión. */
export async function POST(request: Request) {
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();

  const cuerpo = await leerCuerpo(request);
  const alias = limpiarTexto(cuerpo.alias, 30);
  if (!alias) return error("Escribe tu alias.", 400);
  const nombre = limpiarTexto(cuerpo.nombre, 60) || NOMBRE_SALA_POR_DEFECTO;

  // El código es aleatorio; si choca con uno existente, se prueba otro.
  let sala: { id: string; code: string; name: string } | null = null;
  for (let intento = 0; intento < 5 && !sala; intento++) {
    const { data, error: fallo } = await db
      .from("rooms")
      .insert({ code: generarCodigo(), name: nombre })
      .select("id, code, name")
      .single();
    if (data) sala = data;
    else if (fallo?.code !== DUPLICADO) return error("No se pudo crear la sala. Inténtalo de nuevo.", 500);
  }
  if (!sala) return error("No se pudo crear la sala. Inténtalo de nuevo.", 500);

  const token = generarToken();
  const { data: anfitrion } = await db
    .from("participants")
    .insert({ room_id: sala.id, alias, role: "host" })
    .select("id, alias, role")
    .single();
  const { error: falloToken } = anfitrion
    ? await db.from("participant_tokens").insert({ participant_id: anfitrion.id, token_hash: hashToken(token) })
    : { error: true };
  const { error: falloEstilos } = await db
    .from("styles")
    .insert(ESTILOS_POR_DEFECTO.map((name, position) => ({ room_id: sala.id, name, position })));

  if (!anfitrion || falloToken || falloEstilos) {
    await db.from("rooms").delete().eq("id", sala.id);
    return error("No se pudo crear la sala. Inténtalo de nuevo.", 500);
  }

  const respuesta: RespuestaEntrada = {
    sala: { id: sala.id, codigo: sala.code, nombre: sala.name },
    token,
    participante: aParticipante(anfitrion),
  };
  // FR-041: por si nadie vuelve a abrir una sala que terminó, sus fotos se borran ahora (después de responder).
  after(() => limpiarFotosDeSalasTerminadas(db));
  return Response.json(respuesta, { status: 201 });
}

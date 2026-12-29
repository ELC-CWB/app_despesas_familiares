import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { LIMITE_LEITURAS_DIA, LeituraError, lerComprovante } from "@/lib/comprovante";

export const runtime = "nodejs";

const erro = (mensagem: string, status: number) => Response.json({ error: mensagem }, { status });

// Lê a foto de um comprovante e devolve os campos para o formulário. Não grava lançamento nenhum.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return erro("Não autenticado.", 401);

  const corpo = await request.json().catch(() => null);
  const imagem = corpo?.imagem;
  const tipo = corpo?.tipo;
  if (typeof imagem !== "string" || !imagem || imagem.length > 4_000_000 || (tipo !== "despesa" && tipo !== "receita")) {
    return erro("Imagem inválida ou grande demais.", 400);
  }

  const { data: profile } = await supabase.from("profiles").select("group_id").eq("id", user.id).single();
  if (!profile?.group_id) return erro("Sem grupo.", 403);

  if (!process.env.ANTHROPIC_API_KEY) return erro("Leitura de comprovante não configurada.", 500);

  const { data: categorias } = await supabase
    .from("group_categories")
    .select("id, label, tipo")
    .eq("group_id", profile.group_id)
    .order("position");

  const { data: liberado, error: erroLimite } = await supabase.rpc("consumir_leitura_comprovante", {
    p_limite: LIMITE_LEITURAS_DIA,
  });
  if (erroLimite) {
    console.error("[comprovante] limite:", erroLimite.message);
    return erro("Leitura de comprovante indisponível no momento.", 500);
  }
  if (!liberado) return erro(`Limite de ${LIMITE_LEITURAS_DIA} leituras por dia atingido. Preencha manualmente.`, 429);

  try {
    const dados = await lerComprovante(new Anthropic(), {
      imagem,
      tipo,
      categorias: (categorias ?? []).filter((c) => (c.tipo ?? "despesa") === tipo),
    });
    return Response.json(dados);
  } catch (e) {
    if (e instanceof LeituraError) return erro(e.message, 422);
    console.error("[comprovante]", e instanceof Error ? e.message : e);
    return erro("Não foi possível ler o comprovante. Tente novamente.", 502);
  }
}

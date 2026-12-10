import Link from "next/link";

import { Aviso } from "@/components/ui/Aviso";
import { MENSAGENS } from "@/lib/cadastro/mensagens";

/** 401: a pessoa não entrou como equipe. O texto vem com o link para entrar. */
export function AvisoDeSessao() {
  return (
    <Aviso tom="atencao">
      {MENSAGENS.semSessao}{" "}
      <Link
        href="/admin/entrar"
        className="text-primary-strong inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
      >
        Entrar como equipe
      </Link>
    </Aviso>
  );
}

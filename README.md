# Inventário do Lab 10.64

Site estático, sem banco de dados, sem API e sem dependências. O inventário é um arquivo dentro do repositório: `public/inventario.json`. O Git guarda o histórico de versões.

```
public/index.html        página completa (mapa, decodificador, stacks, tabela, histórico)
public/inventario.json   os dados: hosts, nomes de stack e log das alterações
vercel.json              cabeçalhos (noindex etc.)
```

## Como funciona

1. O site carrega o `inventario.json` publicado.
2. Você registra e edita hosts e stacks na página. As alterações ficam salvas no seu navegador e não se perdem ao recarregar. O topo mostra quantas ainda não foram publicadas.
3. Clique em **Baixar inventario.json**, substitua `public/inventario.json` no repositório e faça commit e push.
4. A Vercel publica sozinha. Na próxima vez que a página abrir, ela reconhece que suas alterações já estão no ar e limpa a cópia local.

Se outra pessoa publicar enquanto você edita, a página avisa. Nesse caso, compare os dois arquivos com `git diff` antes de publicar o seu, ou use **Descartar** para recomeçar da versão publicada.

## Gerência vinculada

Hosts de serviço nas zonas 22 e 23, posições +2 a +6, ganham automaticamente a gerência no espelho: `10.64.22.H` tem a gerência em `10.64.20.H`, e `10.64.23.H` tem em `10.64.21.H`.

- **Ao criar o serviço:** a gerência é criada com o nome `<hostname>-mgmt` e a função do plano (por exemplo, "Gerência: aplicação"). Ela recebe o mesmo status e o mesmo responsável do serviço e guarda no campo `vinculo` o IP do serviço.
- **Ao editar, mover ou remover o serviço:** a gerência acompanha. MAC, SO, notas e um hostname ou função personalizados na gerência são preservados.
- **Se já houver um registro no IP de gerência:** ele é vinculado e mantém o nome e os dados que já tinha.
- **Para não vincular:** desmarque a opção no diálogo do host.
- **Para dados antigos ou importados:** use o botão **Vincular gerências** em "Todos os hosts".
- **Nome das stacks 20 e 21:** se a stack não tiver nome próprio, ela usa "Gerência: <nome da stack de serviço>".

## Publicar na Vercel

1. Suba esta pasta para um repositório no GitHub.
2. Na Vercel, vá em **Add New → Project**, importe o repositório e escolha *Framework Preset* **Other**. Não precisa de variáveis nem de build.
3. Cada push no branch principal gera um deploy novo.

Atenção: o site publicado é público para quem tiver o link, e `inventario.json` contém IPs, MACs e hostnames internos. Ative **Settings → Deployment Protection** no projeto, ou mantenha o repositório e o site restritos à equipe.

## Usar sem a Vercel

Abra `public/index.html` direto no navegador para editar offline. Rode `npx serve public` para testar com o arquivo de dados carregado.

## Importar e exportar

- **CSV:** exporta os hosts em CSV separado por `;`, que abre direto no Excel. A importação aceita CSV com `,` ou `;` e cabeçalho `ip;hostname;funcao;mac;so;responsavel;status;notas`. Só `ip` e `hostname` são obrigatórios.
- **Importar:** também aceita um `inventario.json`. Escolha mesclar (atualiza pelo IP) ou substituir tudo. A importação é tudo ou nada: se uma linha for inválida, nada entra e a tela lista os erros.

## Mudar o plano

As faixas, os nomes e as regras ficam no topo do `<script>` em `index.html`, nos blocos `Z`, `I`, `U`, `SN`, `STN` e `LAY` e na função `ty()`. Para ativar uma reserva, como a classe `.15`, acrescente a entrada correspondente e ajuste `ty()`.

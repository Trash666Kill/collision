# Inventário do Lab 10.64

Site estático, sem banco de dados, sem API e sem dependências. O inventário é um arquivo dentro do repositório: `public/inventario.json`. O Git guarda o histórico de versões.

```
public/
  index.html          estrutura da página (sem estilos nem scripts embutidos)
  inventario.json     os dados: hosts, nomes de stack e de posição, cores e histórico
  favicon.svg
  css/styles.css      estilos (tema claro e escuro)
  js/main.js          interface: mapa, zonas, decodificador, tabela, diálogos (ponto de entrada)
  js/plan.js          plano de endereçamento e validação; módulo puro, sem DOM
  js/store.js         estado, operações (criar, editar, mover, vincular gerência), carregar e publicar
  js/colors.js        cores: cálculo de contraste, editor completo e menu do botão direito
  js/menu.js          menu de contexto genérico (posição, teclado, fechamento)
  js/csv.js           exportação e importação de CSV
  js/icons.js         ícones SVG
  js/util.js          utilitários de DOM e armazenamento
vercel.json           cabeçalhos (noindex etc.)
```

O JavaScript usa módulos ES nativos do navegador, então não precisa de build nem de `npm install`. Cada módulo importa só o que usa, e a dependência segue uma direção: `plan` ← `store` ← `colors` ← `main`.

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
- **Onde a gerência aparece:** as zonas .20 e .21 não têm bloco próprio no mapa. Os blocos .22 e .23 indicam onde fica a gerência de cada um, e o botão **Ver gerência** na vista da zona leva até ela.
- **Nome das stacks 20 e 21:** se a stack não tiver nome próprio, ela usa "Gerência: <nome da stack de serviço>".

## Publicar na Vercel

1. Suba esta pasta para um repositório no GitHub.
2. Na Vercel, vá em **Add New → Project**, importe o repositório e escolha *Framework Preset* **Other**. Não precisa de variáveis nem de build.
3. Cada push no branch principal gera um deploy novo.

Atenção: o site publicado é público para quem tiver o link, e `inventario.json` contém IPs, MACs e hostnames internos. Ative **Settings → Deployment Protection** no projeto, ou mantenha o repositório e o site restritos à equipe.

## Rodar localmente

```
npx serve public
```

Depois abra o endereço que aparecer, normalmente http://localhost:3000. Abrir o `index.html` com duplo clique não funciona: o navegador bloqueia módulos ES em `file://`, e a página avisa quando isso acontece.

## Importar e exportar

- **CSV:** exporta os hosts em CSV separado por `;`, que abre direto no Excel. A importação aceita CSV com `,` ou `;` e cabeçalho `ip;hostname;funcao;mac;so;responsavel;status;notas`. Só `ip` e `hostname` são obrigatórios.
- **Importar:** também aceita um `inventario.json`. Escolha mesclar (atualiza pelo IP) ou substituir tudo. A importação é tudo ou nada: se uma linha for inválida, nada entra e a tela lista os erros.

## Nomes das posições

Por padrão, cada posição da stack usa o nome do plano: +2 Aplicação, +3 Banco de dados, +4 Worker / jobs, +5 Cópia green, +6 Reserva. Para renomear, clique com o botão direito numa linha da tabela da stack:

- **Renomear nesta stack:** vale só para aquela VLAN, por exemplo "Redis" na 2302 +3.
- **Renomear em toda a zona:** vira o padrão da zona, por exemplo "Fila" para todo +4 da .23. As stacks que têm nome próprio continuam com ele.
- **Voltar ao padrão** e **Desfazer o nome da zona** removem a personalização.

A gerência espelhada acompanha: com +3 renomeado para "Redis" na 2302, a 2102 +3 mostra "Gerência: Redis". A função das gerências criadas automaticamente usa o mesmo nome. Os nomes ficam em `papeis` no `inventario.json` e aparecem no histórico.

## Cores

Clique com o botão direito numa camada (Infraestrutura, Serviços, Usuários) ou num bloco para abrir o menu de cores. O menu tem sugestões, **Outra cor…**, voltar ao padrão e, num bloco, **Mudar a camada**. Pelo teclado, foque o bloco e use Shift+F10 ou a tecla de menu.

O botão **Cores** abre o editor completo e define uma cor para cada camada e, se você quiser, uma cor própria para cada bloco. Os blocos sem cor própria herdam a da camada. A cor do texto, preto ou branco, é escolhida automaticamente para dar contraste. As cores ficam em `cores` dentro do `inventario.json` e entram no mesmo fluxo de publicação dos hosts.

## Mudar o plano

As faixas, os nomes e as regras ficam em `public/js/plan.js`, nos blocos `Z`, `I`, `U`, `SN`, `STN` e `LAY` e na função `ty()`. Para ativar uma reserva, como a classe `.15`, acrescente a entrada correspondente e ajuste `ty()`.

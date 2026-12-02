# Collision

Mapa e inventário de rede do Lab 10.64. Cada IP pode ter um host registrado, com hostname, função, MAC, SO, responsável, status e notas. Cada stack /29 pode ter nome, e cada posição da stack pode ter um nome próprio. Toda alteração é salva na hora no Supabase, aparece para os outros usuários em tempo real e fica no histórico, com o autor.

## Estrutura

```
public/
  index.html          estrutura da página
  favicon.svg
  css/styles.css      estilos no padrão do Cockpit/PatternFly (tema claro e escuro)
  js/config.js        URL e chave pública do Supabase, nome da ferramenta  ← preencha
  js/db.js            cliente do Supabase (supabase-js via esm.sh, sem build)
  js/store.js         estado, regras (criar, mover, vincular gerência...), salvamento automático, tempo real, login
  js/plan.js          plano de endereçamento e validação; módulo puro, sem DOM
  js/main.js          interface: mapa, zonas, decodificador, tabela, diálogos (ponto de entrada)
  js/colors.js        cores do mapa (editor e menu do botão direito)
  js/menu.js          menu de contexto genérico
  js/nav.js           menu lateral e páginas (#visao, #hosts, #rede, #historico, #plano)
  js/icons.js         ícones do PatternFly (os mesmos do Cockpit)
  js/util.js          utilitários de DOM
supabase/schema.sql   tabelas, segurança (RLS), funções de gravação e tempo real; também atualiza bancos antigos
agente/               agente de presença para o Raspberry Pi (Python, sem dependências) + systemd
vercel.json           cabeçalhos (noindex etc.)
```

## Como os dados são salvos

- **Quando salva:** não há botão de salvar nem de publicar. Cada mudança (host, stack, nome de posição, cor, subtítulo) é gravada assim que você confirma o diálogo ou termina de editar.
- **Status:** o topo mostra **Salvando…**, **Tudo salvo** ou **Não foi salvo**, com o motivo.
- **Lote atômico:** alterações feitas em sequência rápida vão juntas, numa única transação (função `aplicar`). Mover um host junto com a gerência dele grava tudo ou nada.
- **Se o banco recusar:** a tela recarrega o que está gravado, para nunca mostrar algo que não foi salvo.
- **Tempo real:** quem estiver com a página aberta recebe as mudanças dos outros sem recarregar.
- **Autor:** o histórico registra o usuário logado (o metadado `nome` ou o e-mail), definido pelo próprio banco.

## Configurar o Supabase (uma vez)

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Em **SQL Editor → New query**, cole todo o `supabase/schema.sql` e clique em **Run**. O script pode ser rodado de novo sem perder dados, e é assim que você atualiza o banco quando o arquivo muda.

   A tela de login mostra o nome do lab (o subtítulo editável do topo). Para isso o script cria a função `nome_do_lab()`, a única coisa que quem ainda não entrou pode ler, e ela devolve só esse nome. Enquanto o banco não tiver a função, o login usa o último nome visto naquele navegador.
3. Em **Authentication → Sign In / Providers**, desative **Allow new users to sign up**, para que só quem você cadastrar consiga entrar.
4. Em **Authentication → Users → Add user**, crie os usuários com e-mail e senha. Para mostrar um nome no histórico em vez do e-mail, edite o usuário e acrescente em *User metadata*: `{"nome": "Ricardo"}`.
5. Em **Project Settings → API** (ou no botão **Connect**), copie a *Project URL* e a chave pública (*anon public* ou *publishable*) para `public/js/config.js`.

A chave pública pode ficar no repositório: ela só permite o que as políticas RLS liberam, e o schema libera leitura e escrita apenas para usuários logados. Nunca coloque a chave `service_role` ou a *secret* no site.

## Publicar na Vercel

1. Suba o projeto para um repositório no GitHub.
2. Na Vercel, vá em **Add New → Project**, importe o repositório e escolha *Framework Preset* **Other**. Não precisa de variáveis nem de build; o `vercel.json` aponta para `public/`.

## Rodar localmente

```
npx serve public
```

Depois abra o endereço que aparecer. O login e os dados vêm do mesmo Supabase. Abrir o `index.html` com duplo clique não funciona, porque o navegador bloqueia módulos ES em `file://`.

## Título

O nome da ferramenta, **Collision**, fica em `APP_NAME` no `config.js`. O selo acima dele é um subtítulo livre: clique, escreva e tecle Enter. Ele é salvo para todos.

## Apelido

Além do hostname, que segue as regras de DNS, cada host pode ter um **apelido** livre, com espaços, acentos e maiúsculas (por exemplo "Firewall principal"). Ele aparece em itálico embaixo do hostname nas tabelas e no decodificador, e a busca o encontra. Diferente do hostname, o apelido não precisa ser único.

## IPs adicionais

Um host pode ter outros IPs além do principal, como a iDRAC numa VLAN de OOB, uma interface noutra VLAN ou um bond. No diálogo do host, use **+ Adicionar IP** e, se quiser, dê um rótulo a cada um (`iDRAC`, `bond0.22`).

- **No mapa:** cada IP adicional ocupa o seu lugar e aparece com o nome do host dono, marcado como "IP adicional". O "próximo livre" pula esses IPs.
- **Na tabela geral:** os IPs adicionais aparecem embaixo do principal, cada um com a sua bolinha de presença. A busca encontra o host também por eles e pelos rótulos.
- **Regras:** um IP pertence a um host só, seja como principal ou como adicional. A página recusa e o banco também, por uma trigger. Os IPs adicionais seguem as mesmas regras de rede, gateway e broadcast.
- **Ao remover o host:** os IPs adicionais são liberados junto.
- **MAC por IP:** cada IP adicional pode ter o seu MAC, útil para a iDRAC, que tem placa própria.
- **IP já cadastrado como host separado:** se você adiciona, por exemplo, `10.64.16.2` ao `hv-01` e ele já existe sozinho em Out-of-Band, o diálogo oferece **Incorporar a este host**. Ao salvar (com confirmação), o host separado deixa de existir e vira o IP adicional, trazendo a função como rótulo e o MAC. Quem rodava nele passa a rodar no `hv-01`, e a operação fica no histórico. Se o IP for IP adicional de outro host, é preciso removê-lo de lá primeiro.

## Máquina física e MAC repetido

No diálogo do host, o campo **Máquina física** diz em que máquina ele roda. Você pode escrever o IP ou o hostname de outro host, por exemplo `pi5`.

- **Na tabela:** o serviço mostra "em pi5", e a máquina mostra "hospeda 3: mastersp, masterntp, …".
- **Gerências:** acompanham a máquina do serviço.
- **Mudar o IP da máquina:** os hosts que rodam nela acompanham.
- **Remover a máquina:** o campo fica vazio nesses hosts.
- **MAC repetido:** se dois hosts têm o mesmo MAC e não estão na mesma máquina física, aparece um ⚠ ao lado do MAC e um aviso no diálogo. É só um aviso, e nada é bloqueado. Para três serviços num mesmo Raspberry Pi, cadastre o Pi (por exemplo em .17) e aponte os serviços para ele: o aviso some.

## Hostname único

Dois hosts não podem ter o mesmo hostname, porque o DNS depende disso. O diálogo recusa, e o banco também, com um índice único. Se o seu banco já tiver nomes repetidos, o `schema.sql` para e diz quais são; renomeie-os no Collision e rode o script de novo.

## Presença (quem está no ar)

O agente em `agente/` roda no Raspberry Pi a cada 5 minutos. Ele faz ping nas faixas do lab, pega os MACs (da tabela ARP do Linux e, se configurado, das concessões do Kea) e grava no Supabase quem respondeu. No Collision:

- **Bolinha ao lado de cada IP:** ● verde está respondendo (visto nos últimos 12 minutos), ● cinza já respondeu mas não responde agora, ○ nunca respondeu. Passe o mouse para ver quando foi visto.
- **"Na rede, sem cadastro":** IPs do plano que responderam nas últimas 24 h e não estão cadastrados. O botão **Registrar** já preenche o MAC.
- **No diálogo do host:** o Collision avisa se o agente viu aquele IP com outro MAC, ou oferece o MAC visto quando o campo está vazio.
- **Agente parado:** se o agente não roda há mais de 12 minutos, um aviso aparece na seção.

As bolinhas e a seção só aparecem depois que o agente rodar pela primeira vez.

### Instalar o agente

1. No Supabase, rode o `supabase/schema.sql` atualizado e crie um usuário só para o agente em **Authentication → Users** (por exemplo `agente@seu-dominio`), com uma senha forte e `{"nome": "Agente"}` em *User metadata*.
2. No Pi:
   ```
   sudo mkdir -p /opt/collision
   sudo cp agente/collision-agente.py /opt/collision/
   sudo cp agente/collision-agente.env.example /etc/collision-agente.env
   sudo chmod 600 /etc/collision-agente.env
   sudo nano /etc/collision-agente.env          # URL, chave pública, e-mail e senha do agente
   ```
3. Teste sem gravar e depois gravando:
   ```
   sudo sh -c 'set -a; . /etc/collision-agente.env; python3 /opt/collision/collision-agente.py --teste'
   sudo sh -c 'set -a; . /etc/collision-agente.env; python3 /opt/collision/collision-agente.py'
   ```
4. Ative o timer:
   ```
   sudo cp agente/collision-agente.service agente/collision-agente.timer /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now collision-agente.timer
   journalctl -u collision-agente -n 20              # ver as últimas execuções
   ```

O agente usa a chave pública e um usuário comum, como a página; nenhuma chave secreta fica no Pi. O ping alcança todas as VLANs roteadas, mas o MAC só aparece para quem está no mesmo segmento do Pi ou tem concessão no Kea. Para ler o arquivo do Kea, descomente as linhas indicadas no `.service`.

## Gerência vinculada

Hosts de serviço nas zonas 22 e 23, posições +2 a +6, ganham automaticamente a gerência no espelho: `10.64.22.H` tem a gerência em `10.64.20.H`, e `10.64.23.H` tem em `10.64.21.H`.

- **Ao criar o serviço:** a gerência é criada com o nome `<hostname>-mgmt` e a função do plano (por exemplo, "Gerência: aplicação"). Ela recebe o mesmo status e o mesmo responsável do serviço e guarda no campo `vinculo` o IP do serviço.
- **Ao editar, mover ou remover o serviço:** a gerência acompanha. MAC, SO, notas e um hostname ou função personalizados na gerência são preservados.
- **Se já houver um registro no IP de gerência:** ele é vinculado e mantém o nome e os dados que já tinha.
- **Para não vincular:** desmarque a opção no diálogo do host.
- **Hosts sem gerência vinculada:** o botão **Vincular gerências** em "Todos os hosts" vincula todos de uma vez.
- **Onde a gerência aparece:** as zonas .20 e .21 não têm bloco próprio no mapa. Os blocos .22 e .23 indicam onde fica a gerência de cada um, e o botão **Ver gerência** na vista da zona leva até ela.
- **Nome das stacks 20 e 21:** se a stack não tiver nome próprio, ela usa "Gerência: <nome da stack de serviço>".

## Nomes das posições

Por padrão, cada posição da stack usa o nome do plano: +2 Aplicação, +3 Banco de dados, +4 Worker / jobs, +5 Cópia green, +6 Reserva. Para renomear, clique com o botão direito numa linha da tabela da stack:

- **Renomear nesta stack:** vale só para aquela VLAN, por exemplo "Redis" na 2302 +3.
- **Renomear em toda a zona:** vira o padrão da zona, por exemplo "Fila" para todo +4 da .23. As stacks que têm nome próprio continuam com ele.
- **Voltar ao padrão** e **Desfazer o nome da zona** removem a personalização.

A gerência espelhada acompanha: com +3 renomeado para "Redis" na 2302, a 2102 +3 mostra "Gerência: Redis". A função das gerências criadas automaticamente usa o mesmo nome. Os nomes ficam no Supabase, na tabela `config` com a chave `papeis`, e aparecem no histórico.

## Cores

Clique com o botão direito numa camada (Infraestrutura, Serviços, Usuários) ou num bloco para abrir o menu de cores. O menu tem sugestões, **Outra cor…**, voltar ao padrão e, num bloco, **Mudar a camada**. **Todas as cores…** abre o editor completo. Os blocos sem cor própria herdam a da camada, e o texto fica preto ou branco conforme o contraste. Pelo teclado, foque o bloco e use Shift+F10 ou a tecla de menu.

## Mudar o plano

As faixas, os nomes e as regras ficam em `public/js/plan.js`, nos blocos `Z`, `I`, `U`, `SN`, `STN` e `LAY` e na função `ty()`. Para ativar uma reserva, como a classe `.15`, acrescente a entrada correspondente e ajuste `ty()`.

# Consolidação Plan./Exec. | Console de Dados

Aplicacao web estatica com idioma padrao em portugues e alternancia para portugues, ingles e chines simplificado para carregar os arquivos planejado e realizado no navegador, consolidar os dados e baixar `MVV_RD_CONSOLIDADO_FINAL.xlsx`.
Tambem permite anexar somente o arquivo planejado para baixar `MVV_PLANO_PERFURACAO_ORGANIZADO.xlsx`.
Tambem permite anexar somente o arquivo executado para baixar `RD_EXECUTADO_ORGANIZADO.xlsx`.

## Como usar

1. Abra a pagina publicada no GitHub Pages.
2. Anexe `PLANEJADO.xlsx` e, se for consolidar, `REALIZADO.txt`.
3. Clique em `Consolidar MVV + RD`. Para uma saída isolada, use `Organizar planejado` ou `Organizar executado` no módulo `01 · MVV + RD`.
4. Baixe o workbook quando o link aparecer; o log tecnico fica disponivel no painel `Resumo`.

Na consolidação MVV × RD, a coluna `Geometry` do planejado vem logo após `ID`. As linhas planejadas permanecem primeiro e na ordem do projeto. Ao final, são incluídos os furos únicos levantados (`L-` ou `L_`) ou executados (`E-`) sem referência planejada. Essas linhas recebem `ID` numérico sem prefixo, descrição `Added` e as coordenadas RD nos campos de collar. Como `REALIZADO.txt` não contém profundidade, o sistema solicita a cota do pé e a subfuração (iniciada em 0 m), sugere a moda de `Z Toe` planejado e calcula `Z_RD - cota do pé + subfuração`. Quando existem levantado (`L-` ou `L_`) e executado (`E-`) para o mesmo número, o levantamento tem preferência. Um levantamento ou executado com referência no projeto fica somente na linha MVV correspondente, sem gerar uma linha adicional.

Para baixar somente os furos com correspondência na RD, use o botão `Baixar somente furos com correspondência Y_RD` no módulo `01 · MVV + RD`. Marque um ou mais tipos (`Produção`, `Pré-corte`, `Buffer`, em qualquer combinação), e marque `Incluir furos Added` se quiser os furos sem referência planejada no final. A planilha tem as mesmas colunas do consolidado, mas somente com os furos planejados que têm `Y_RD`; a aba `RD_TRATADA` continua completa e o `LOG_VALIDACAO` registra o filtro aplicado. Se houver Added incluídos e a cota do pé ainda não estiver informada, o mesmo formulário do consolidado é aberto antes do download.

Para organizar somente o dado planejado, anexe `PLANEJADO.xlsx` no módulo `01 · MVV + RD`, clique em `Organizar planejado` e baixe o workbook gerado.
Na leitura do `REALIZADO.txt`, texto no segundo campo (por exemplo `d` ou `Piquete`) não bloqueia a consolidação: o valor é ignorado e cada ocorrência aparece como aviso na tela (em até 20 itens, com o total) e no log JSON do resumo. Separador `;`, espaços e vírgulas finais são tolerados. Coordenadas ausentes ou não numéricas e IDs sem prefixo `L-`, `L_` ou `E-` continuam interrompendo a execução, exceto os IDs listados em `matching.rd_ignored_ids` (atualmente `1000`), que são desconsiderados com aviso `rd_ignored_by_config` na tela e no log JSON. IDs com sufixo de repetição (ex.: `L_74_1`) são lidos como o furo base (`74`); se o furo já tem um registro válido anterior, o duplicado é ignorado. IDs alfanuméricos fora da MVV (ex.: `L_12A`) são excluídos da consolidação. Ambos os casos aparecem como aviso na tela e no log JSON, com a linha de origem.

Para organizar somente o executado, anexe `REALIZADO.txt` no módulo `01 · MVV + RD` e clique em `Organizar executado`. Escolha `Com profundidade` para informar a cota do pé e, se necessário, a subfuração; a profundidade será calculada pela diferença entre a cota de topo do arquivo, a cota do pé e a subfuração. Escolha `Sem profundidade (somente colunas)` para gerar apenas `ID`, `Y`, `X` e `Z`, sem solicitar parâmetros de profundidade. Quando o mesmo número de furo aparecer mais de uma vez, o registro `L-` ou `L_` (levantado) permanece; o registro `E-` (executado) só é mantido quando não existe levantamento correspondente.

Para consolidar um projeto para O-PitDev, use o módulo `02 · Consolidação O-PitDev`. Anexe o levantamento de campo em `.csv` ou `.txt` e o plano planejado em `.xlsx`. O levantamento fornece `ID`, `Y`, `X` e `Z`; o plano fornece `Diâmetro`, `Azimute`, `Ângulo planejado` (a coluna `Dip` do arquivo atual), `Profundidade` (a coluna `Depth`) e `Z Toe`. Quando existirem furos auxiliares, a cota do pé já aparece sugerida com o valor mais frequente de `Z Toe`; o usuário pode alterar a sugestão antes de consolidar. A coluna `Ângulo do talude` é calculada por `90 - Ângulo planejado`. O download gera `CONSOLIDACAO_PROJETO_O-PITDEV.xlsx` com a tabela consolidada e o log de correspondências.
Para organizar somente o levantado para o O-PitDev, anexe apenas o `.csv` ou `.txt` no mesmo quadro e clique em `Organizar somente o levantado`. Antes de gerar, o sistema abre os campos opcionais `Cota do pé (m)` e `Subfuração (m)`. Há também o campo `Diâmetro`: se o plano planejado estiver anexado, ele vem preenchido com a moda de `Diameter` do plano. Com diâmetro informado, o arquivo acrescenta a coluna `diametro` após `Z`. Se o plano planejado estiver anexado, os campos vêm preenchidos com a moda de `Z Toe` (cota do pé) e a moda de `Sub Drill` (subfuração) do plano; você pode alterar todos os valores antes de organizar. Sem cota do pé, o download `LEVANTAMENTO_O-PITDEV_ORGANIZADO.xlsx` contém somente `ID`, `Y`, `X` e `Z`, na ordem do arquivo. Com cota do pé, acrescenta `z_toe`, `subfuracao` (0 quando vazia) e `profundidade` calculada por `Z − cota do pé + subfuração`. O plano não é solicitado, e o quinto campo vazio do exportador Enaex não é exportado.

Para juntar projetos de desmonte em CSV, abra `Juntar projetos de desmonte`, selecione dois ou mais arquivos `.csv` e organize-os com os botões de subir e descer. A ordem exibida define `Plano 1`, `Plano 2` e seguintes: o `Number` do primeiro arquivo fica igual, o segundo recebe `+10.000`, o terceiro `+20.000`, e assim por diante. Remova arquivos da lista quando necessário. O processamento é local no navegador e altera somente os valores da coluna `Number`; os demais campos e a ordem original das linhas são preservados. O download gera `PLANOS_DE_FUROS_COMBINADOS.csv` com um único cabeçalho, separador vírgula-espaço e finais de linha CRLF. Arquivos com cabeçalhos incompatíveis, IDs inválidos ou colisões após o acréscimo são rejeitados sem gerar saída.

O arquivo planejado é validado pelo conjunto de abas e colunas, não apenas pela extensão `.xlsx`. Arquivos legados como `REG43.xlsx`, com as abas `PROJETO PERFURAÇÃO`, `LEV R&D` e `MEDIÇÃO`, não são tratados como `PLANEJADO.xlsx` MVV quando não possuem todas as colunas do contrato. Nessa situação a aplicação identifica o formato, informa as colunas ausentes e interrompe a geração; nenhum workbook incompleto é criado por preenchimento ou cálculo presumido.

## Caracteristicas

- Processamento 100% client-side.
- Sem backend e sem envio dos arquivos para servidor.
- Validacao antes do processamento.
- Identificacao do formato da planilha antes da organizacao; fontes legadas incompatíveis sao bloqueadas com mensagem explicita.
- Deduplicacao da RD com prioridade dos prefixos levantados `L-` e `L_` sobre `E-`.
- Seletor de idioma para portugues, ingles e chines simplificado.
- Interface com os três módulos visíveis, fundo branco, vermelho Enaex nas ações e uma única marca Enaex na barra superior.
- Título da página e da barra superior: `Consolidação Plan./Exec. | US Vale Verde`, definido em `config.json` (`app.title` e `hubbar_title` de cada idioma).
- Ações principais e isoladas ficam visíveis em cada módulo; a página não usa seções recolhidas para os fluxos.
- O resumo só ocupa espaço depois que existe uma saída; o log técnico permanece expansível.
- O módulo O-PitDev fica visível ao abrir a página, sem depender do fluxo MVV + RD.
- O-PitDev oferece consolidação com plano e organização independente somente do levantamento.
- O-PitDev sugere automaticamente a cota do pé pela moda da coluna `Z Toe` do plano e permite editar o valor antes da consolidação.
- A organização do executado permite exportar com profundidade ou somente com as colunas `ID`, `Y`, `X` e `Z`.
- O fluxo CSV permite juntar qualquer quantidade de planos, com ordem configurável e acréscimos progressivos de `10.000` somente na coluna `Number`.
- A deduplicação do executado mantém `L-` ou `L_` sobre `E-` para o mesmo número de furo e conserva `E-` apenas quando não há levantamento correspondente.
- Links de download aparecem somente depois de uma geracao valida.
- Workbook final com `CONSOLIDADO_FINAL`, `RD_TRATADA` e `LOG_VALIDACAO`.
- A consolidação inclui ao final os furos únicos da RD que não existem no planejado e identifica a quantidade/IDs incluídos no resumo e no log.
- Exportacao MVV-only com a aba `PLANO_MVV` e somente as colunas configuradas.

## Execucao local

```bash
npm test
```

Para abrir localmente, use um servidor estatico e navegue ate `index.html`.

## Publicacao no GitHub Pages

1. Faça push dos arquivos para o branch principal do repositorio.
2. Ative GitHub Pages apontando para a raiz do branch.
3. A pagina inicial sera `index.html`.

## Estrutura

```text
index.html
main.js
config.json
styles.css
src/
tests/
input/
output/
logs/
```

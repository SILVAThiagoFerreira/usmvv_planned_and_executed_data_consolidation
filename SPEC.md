# SPEC

## Objetivo

Consolidar MVV e RD no navegador, gerar um workbook Excel e permitir que o usuario apenas anexe os arquivos de entrada.
Tambem existe um fluxo RD-only para formatar apenas o executado em um workbook separado.

## Decisoes obrigatorias

- O processamento ocorre 100% no navegador.
- Nenhum arquivo e enviado para servidor.
- A interface abre em portugues por padrao.
- O seletor de idioma permite portugues, ingles e chines simplificado.
- A troca de idioma altera apenas a interface da pagina, nao o workbook gerado.
- O titulo exibido na area de trabalho e `Consolidação Plan./Exec. | US Vale Verde`.
- A marca antiga nao aparece na interface.
- A interface usa fundo branco, estilo minimalista e uma única marca Enaex na barra superior. O vermelho Enaex (`#e20613`) aparece apenas em ações primárias, marcadores de módulo e bordas de destaque.
- O badge `Somente local` nao aparece na interface.
- O botao principal em portugues exibe `Consolidar MVV + RD`.
- As ações MVV-only e RD-only ficam visíveis no módulo `01 · MVV + RD` como `Organizar planejado` e `Organizar executado`.
- O quadro O-PitDev exibe `Organizar somente o levantado` como ação independente do plano.
- O subtitulo longo de validacao nao aparece na interface em portugues.
- O fluxo em portugues exibe `PLANEJADO.xlsx` e `REALIZADO.txt` nos cartões de entrada.
- Os cartões de upload exibem os rótulos `PLANEJADO.xlsx`, `REALIZADO.txt`, `Levantamento de campo`, `Plano planejado` e `Planos CSV`; as descrições de apoio ficam somente para leitores de tela.
- O status inicial em portugues exibe `Anexe o planejado para começar.`.
- Quando apenas o arquivo executado estiver carregado, o status deve indicar que o usuario pode organizar somente o executado.
- Cada módulo tem título e não exibe bloco de instruções; o log tecnico fica em detalhe expansível.
- O resumo fica oculto enquanto não há saída válida e aparece após a geração; em caso de erro, permanece disponível para o diagnóstico.
- Ao abrir a página, todos os módulos ficam visíveis: `01 · MVV + RD`, `02 · Consolidação O-PitDev` e `03 · Juntar projetos de desmonte`. Não existem seções recolhidas.
- Os links de download permanecem ocultos ate que um workbook valido seja gerado.
- O módulo O-PitDev fica visível e não depende do fluxo MVV/RD.
- Textos explicativos (subtítulos, dicas, fórmulas e títulos de seção) ficam fora da tela, com a classe `sr-only`. Ficam visíveis apenas títulos de módulo, rótulos de campo, botões, opções de cálculo, estado e avisos.
- Em telas acima de 880 px, os módulos 01 e 02 ficam lado a lado e o módulo 03 ocupa a largura total; abaixo disso, os módulos empilham em uma coluna, sem rolagem horizontal.
- A ordem dos planos CSV aparece somente depois que há arquivos selecionados; antes disso, a área de anexo ocupa a largura do módulo 03.
- Os quatro seletores de arquivo e as ações de processamento permanecem focaveis por teclado, com nome e formato associados para tecnologia assistiva.
- Os estados de processamento sao anunciados com `role`, `aria-live` e `aria-busy`; erros usam alerta explicito.
- Parametros invalidos de furos auxiliares exibem mensagem no formulario e preservam os arquivos selecionados.
- Os prefixos de levantamento `L-` e `L_` têm prioridade sobre `E-` na RD.
- Se houver levantamento e executado para o mesmo furo, o registro `L` é mantido na base tratada.
- Se nao houver RD para um furo, os campos finais usam MVV.
- O workbook final e gerado como download.
- A interface tambem permite anexar somente o arquivo planejado e gerar um plano planejado organizado, sem exigir realizado.
- A interface tambem permite anexar somente o arquivo executado e gerar um workbook com `ID`, `Y`, `X`, `Z` e `Profundidade`.
- A planilha `.xlsx` deve ser identificada pelo contrato de abas e cabeçalhos antes da organização; a extensão do arquivo, sozinha, nao determina que ele seja um `PLANEJADO.xlsx` MVV.
- Perfis legados reconhecidos em `config.json`, como `REG43`, devem ser bloqueados quando nao contiverem o conjunto completo de colunas do plano. A mensagem deve informar o perfil, as colunas ausentes e que nenhum XLSX foi gerado.
- Nenhum campo ausente de um perfil incompatível pode ser preenchido por cálculo, outra aba ou valor padrão sem um mapeamento de fonte documentado.

## Entradas

### MVV

- Arquivo Excel `.xlsx`.
- Aba configurada em `config.json`.
- Colunas obrigatorias na ordem de extracao:
  - `ID`
  - `Geometry`
  - `Type`
  - `Descricao`
  - `Diameter`
  - `X Collar`
  - `Y Collar`
  - `X Toe`
  - `Y Toe`
  - `Z Toe`
  - `Z Collar`
  - `Depth`
  - `Sub Drill`
  - `Azimuth`
  - `Dip`

### Plano MVV organizado

- Entrada: somente o arquivo planejado `.xlsx`.
- Saida: workbook `MVV_PLANO_PERFURACAO_ORGANIZADO.xlsx`.
- Aba: `PLANO_MVV`.
- A ordem e as linhas seguem a MVV.
- Somente `ID` e obrigatorio por linha; demais colunas podem sair em branco quando estiverem vazias na MVV.
- Campos numericos preenchidos devem ser numericos.
- Todas as colunas fora da lista abaixo sao removidas:
  - `ID`
  - `Type`
  - `Explosivo`
  - `Diameter`
  - `X Collar`
  - `Y Collar`
  - `Z Collar`
  - `Depth`
  - `Sub Drill`
  - `Azimuth`
  - `Dip`
  - `Tampao`
  - `Carga`

### RD

- Arquivo texto `.txt`.
- Estrutura por linha:
  - `ID do furo`
  - segundo campo (normalmente vazio; ver regra de tolerância abaixo)
  - `Y`
  - `X`
  - `Z`
- Tolerâncias de leitura (aplicadas antes da validação, em `reader.js`):
  - o separador padrão é `,` (`input.rd_delimiter`); quando a linha não contém `,` e contém `;` (`input.rd_alternate_delimiters`), o `;` é usado;
  - espaços em volta de cada campo são removidos;
  - linhas em branco são ignoradas;
  - campos vazios no final da linha, além dos 5 campos esperados (vírgula final), são descartados.
- Segundo campo não vazio (por exemplo `d`, `Piquete` ou qualquer texto): o valor é ignorado, o registro é processado normalmente com os demais campos e um aviso não bloqueante é registrado com a linha e o valor (`rd_ignored_second_field`). Os avisos aparecem na interface e no log; não interrompem a consolidação.

### RD-only

- Entrada: somente o arquivo executado `.txt`.
- O usuario escolhe o formato de exportação `Com profundidade` ou `Sem profundidade (somente colunas)`.
- No modo com profundidade, informa a cota do pé em metros e, quando houver, a subfuração; a profundidade é calculada para cada registro.
- No modo sem profundidade, nenhum parâmetro de cota é solicitado e a saída contém somente `ID`, `Y`, `X` e `Z`.
- Saida: workbook `RD_EXECUTADO_ORGANIZADO.xlsx`.
- Aba: `RD_EXECUTADO`.
- `ID` no RD-only usa somente o numero do furo, sem letras nem tracos.

## Regras de processamento

- O identificador de comparacao e o numero do furo sem prefixo.
- `L_157`, `L-157` e `E-157` mapeiam para `157`.
- `E-` so e usado quando nao houver `L-` nem `L_` para o mesmo furo.
- Em duplicidade com o mesmo prefixo, o primeiro registro valido e mantido.
- Sufixo de repeticao: quando o ID sem prefixo nao existe na MVV e casa com `matching.rd_repetition_suffix_pattern` (`^(.+)_(\d+)$`), o sufixo e removido para obter o numero do furo (ex.: `L_74_1` vira furo `74`). `ID_RD` preserva o texto original. A regra de duplicidade acima continua valendo: se o furo 74 ja tem `L_74` antes na RD, `L_74_1` nao e usado e gera o aviso `rd_id_suffix_ignored`. Se o ID completo existir na MVV (ex.: `74_1`), nao ha remocao.
- A ordem final segue a MVV.
- `PROFUNDIDADE_FINAL` usa `Z_RD - Z Toe` quando RD existir.
- Sem RD, `PROFUNDIDADE_FINAL` usa `Depth` da MVV.
- `PROFUNDIDADE_FINAL` e formatada com 2 casas decimais no workbook final.
- A saída mantém todas as linhas MVV na ordem de origem e, depois delas, acrescenta os furos únicos levantados (`L-` ou `L_`) ou executados (`E-`) cujo identificador normalizado não existe na MVV, em ordem numérica de furo.
- A coluna `Geometry` da MVV segue no consolidado logo após `ID`, com o texto aparado.
- Geometria dos furos Added: cada linha sem referência planejada recebe em `Geometry` a geometria do furo planejado mais próximo seguida de `-Apropriado` (ex.: `LIB61-Apropriado`). Proximidade: distância planar entre `X_RD`/`Y_RD` do registro RD e `X Collar`/`Y Collar` de cada linha MVV. Empate: vence a primeira linha na ordem da MVV. Se o furo mais próximo não tiver `Geometry`, a execução para com erro explícito. Campos e sufixo ficam em `matching.unplanned_import` (`geometry_field`, `geometry_reference_x_field`, `geometry_reference_y_field`, `geometry_suffix`).
- Nas linhas sem referência planejada, `ID` recebe o número de `ID_RD` sem prefixo nem traço, `Descricao` recebe `Added`, e `X Collar`, `Y Collar` e `Z Collar` espelham `X_RD`, `Y_RD` e `Z_RD` do registro selecionado.
- Nas linhas sem referência planejada, `ID_RD`, `TIPO_RD`, `Y_RD`, `X_RD` e `Z_RD` preservam a fonte RD. Como RD não contém profundidade, a interface solicita cota do pé e subfuração, sugere a moda de `Z Toe` do plano e permite editar. A fórmula `Z_RD - cota do pé + subfuração` preenche `Z Toe`, `Sub Drill`, `Depth`, `Profundidade` e `PROFUNDIDADE_FINAL`. Campos sem origem nem regra de cálculo, como `X Toe`, `Y Toe`, `Type`, `Diameter`, `Azimuth` e `Dip`, ficam vazios.
- Um registro RD com referência MVV permanece somente na linha planejada correspondente; nenhum registro duplicado é acrescentado. Se houver `L-` ou `L_` e `E-` para o mesmo número, o registro `L` é selecionado; nenhum segundo registro é acrescentado para o `E-`.
- O resumo e o log registram a quantidade e os IDs RD sem referência planejada que foram acrescentados.
- No fluxo RD-only, `Profundidade` e calculada por `Z (cota de topo) - cota do pé + subfuração` para cada linha.
- No fluxo RD-only sem profundidade, a organização mantém somente `ID`, `Y`, `X` e `Z`, sem calcular ou exportar `Profundidade`.
- No fluxo RD-only, `ID` usa o numero do furo sem prefixo e sem caracteres nao numericos.
- Para números de furo duplicados, `L-` ou `L_` (levantado) tem prioridade; `E-` (executado) só permanece quando não existe um registro `L` para o mesmo número.

## Validacao

- MVV sem a coluna `Geometry`, ou com `Geometry` vazio em linha com `ID`, interrompe com erro explícito e não gera saída parcial.

- MVV deve conter todas as colunas requeridas.
- Para o plano MVV organizado, a MVV deve conter todas as colunas da saida `PLANO_MVV`.
- Antes da validação das linhas, `validator.js` deve comparar o conjunto de abas e cabeçalhos com os perfis incompatíveis configurados. O perfil `REG43` é identificado pelas abas `PROJETO PERFURAÇÃO`, `LEV R&D`, `MEDIÇÃO` e pelos cabeçalhos `ID`, `Diametro`, `X Toe`, `Y Toe`, `Z Toe`.
- Um perfil incompatível interrompe o fluxo antes de `processor.js` e `writer.js`; o link de download permanece oculto.
- MVV deve ter as colunas numericas validas para o calculo.
- Em `Dip`, valores vazios ou exatamente `-` sao aceitos e normalizados para `0`; outros textos nao numericos continuam invalidos.
- RD deve ter exatamente 5 campos após as tolerâncias de leitura (separador `;`, espaços e vírgulas finais vazias). Qualquer outra quantidade de campos é erro.
- Ausência de ID, ID sem prefixo válido e coordenadas X/Y/Z ausentes ou não numéricas continuam sendo erros que interrompem a execução, exceto os IDs desconsiderados por configuração (regra abaixo).
- IDs listados em `matching.rd_ignored_ids` (atualmente `1000`) são desconsiderados por configuração: a linha inteira fica fora da consolidação, do executado sem profundidade e do `RD_TRATADA`, mesmo sem prefixo válido, e gera aviso `rd_ignored_by_config` com a linha e o ID. A comparação usa o texto do ID sem espaços nas extremidades. Qualquer outro ID sem prefixo continua bloqueando. Lista vazia desliga a regra.
- Avisos da RD (`rd_ignored_second_field`, `rd_ignored_by_config`, `rd_id_suffix_normalized`, `rd_id_suffix_ignored`, `rd_unplanned_id_skipped`) são listados na interface em até `validation.warning_display_limit` itens e, completos, no log JSON do resumo.
- O segundo campo da RD pode conter qualquer texto; quando não estiver vazio, é ignorado com aviso e não gera erro.
- Linha RD sem número de furo válido que não existe na MVV (ID alfanumérico, por exemplo `L_12A`) não entra na consolidação nem no executado sem profundidade. A linha é excluída com aviso `rd_unplanned_id_skipped` (linha e ID), sem interromper a execução. Coordenadas e estrutura da linha continuam bloqueando.
- IDs da RD devem iniciar com `L-`, `L_` ou `E-`.
- Coordenadas da RD devem ser numericas.
- Arquivos invalidos bloqueiam o processamento.
- A profundidade informada para o fluxo RD-only deve ser numerica e maior que zero.
- A cota do pe dos auxiliares deve ser maior que zero e a subfuracao deve ser igual ou maior que zero; valores invalidos nao podem falhar silenciosamente.

## Regra de furos auxiliares

IDs do levantamento ausentes no plano são furos auxiliares. A interface solicita a cota do pé e a subfuração; a profundidade auxiliar é `Z do levantamento - cota do pé + subfuração`. Esses parâmetros valem somente para auxiliares; furos presentes no plano mantêm a profundidade planejada.

## Saidas

- Aba `CONSOLIDADO_FINAL`.
- Aba `RD_TRATADA`.
- Aba `LOG_VALIDACAO`.
- Fluxo RD-only: uma unica aba `RD_EXECUTADO`, com `ID`, `Y`, `X`, `Z` e opcionalmente `Profundidade` conforme o formato escolhido, sem log adicional.

## Exportação filtrada por correspondência Y_RD

Esta seção define o botão `Baixar somente furos com correspondência Y_RD`, no módulo `01 · MVV + RD`, abaixo de `Consolidar MVV + RD`. Parâmetros em `config.json` > `matched_export`.

### Critérios

- Usa os mesmos arquivos MVV e RD e a mesma consolidação do botão principal; não depende de o consolidado ter sido gerado antes.
- Um furo planejado entra somente quando a linha MVV tem `Y_RD` preenchido, ou seja, existe correspondência na RD (`matched_export.match_field`).
- Tipos do furo, escolhidos por caixas de seleção múltipla, em `matched_export.type_options`: `Produção` (`Type` = `Production`), `Pré-corte` (`Type` = `Pre-Splitting`) e `Buffer` (`Type` = `Buffer`). Podem ser marcados em qualquer combinação não vazia: as 7 combinações possíveis são Produção; Pré-corte; Buffer; Produção e Pré-corte; Produção e Buffer; Pré-corte e Buffer; ou os três. Sem nenhum tipo marcado, a geração não ocorre e a mensagem `matched_export_no_type` é exibida. A comparação ignora maiúsculas e espaços nas extremidades. O padrão (`matched_export.default_types`) é `Produção` e `Pré-corte`.
- Os tipos são sempre aplicados na ordem de `type_options` (Produção, Pré-corte, Buffer), independentemente da ordem em que foram marcados; por isso a mesma combinação gera sempre o mesmo nome de arquivo.
- Furos planejados com `Y_RD` cujo `Type` não está no filtro são excluídos e contados no log.
- Furos Added (linhas RD-only, `Descricao` = `Added`) entram somente quando `Incluir furos Added` está marcado; o padrão é desmarcado. Entram ao final, na ordem da consolidação, independentemente do tipo escolhido.
- A ordem das linhas segue a MVV; os Added, a ordem da consolidação.
- Quando há furos Added incluídos e a cota do pé ainda não foi informada, o app abre o mesmo formulário `Profundidade dos furos Added` do consolidado; a profundidade é `Z_RD − cota do pé + subfuração`. Depois de confirmado, o arquivo é baixado.
- Se nenhuma linha atender ao filtro, a geração falha com a mensagem `matched_export_empty` e nenhum arquivo é baixado.

### Saída

- Download direto, sem substituir o link `Baixar MVV_RD_CONSOLIDADO_FINAL.xlsx`.
- Nome, configurável em `matched_export`: `MVV_RD_CONSOLIDADO_Y_RD_<tipo>[_ADDED].xlsx`, com `<tipo>` = os sufixos dos tipos marcados, unidos por `_`, na ordem de `type_options`: `PRODUCAO`, `PRE-CORTE`, `BUFFER` (ex.: `PRODUCAO_PRE-CORTE_BUFFER`), e `_ADDED` quando os Added estiverem incluídos.
- Aba `CONSOLIDADO_FINAL`: somente as linhas filtradas, com as mesmas colunas do consolidado.
- Aba `RD_TRATADA`: completa, sem filtro.
- A planilha filtrada traz a mesma coluna `Geometry` do consolidado, incluindo a geometria dos furos Added quando incluídos.
- Aba `LOG_VALIDACAO`: completa, com um bloco extra nas colunas `G:H`, `Exportação filtrada por Y_RD`, com o tipo, se os Added foram incluídos, os planejados no consolidado, os planejados sem `Y_RD`, os planejados fora do tipo, os Added disponíveis e as linhas exportadas.
- Status na própria área do botão: gerando, concluído (nome e quantidade de linhas) ou erro. Ele não altera o resumo nem o link do consolidado.

### Validação

- Tipo desconhecido em `matched_export.type_options` (ou na seleção), lista de tipos vazia ou inclusão de Added que não seja booleana interrompe com erro explícito.
- Origem das linhas (`planned` ou `added`) é fornecida por `processor.js`; linha sem origem conhecida interrompe o filtro. O filtro não deduz a origem pelo texto de `Descricao`.

## Consolidação de Projeto para O-PitDev

- O novo quadro funciona separadamente dos fluxos MVV/RD e processa tudo localmente no navegador.
- O `Levantamento de Campo Enaex` aceita `.csv` ou `.txt` delimitado por vírgula, com as colunas posicionais `ID`, `Y`, `X`, `Z` e, opcionalmente, uma quinta coluna vazia após a última vírgula.
- O `Plano de Perfuração Planejado` aceita `.xlsx`, usa a aba configurada em `config.json` e localiza `ID`, `Diameter`/`Diâmetro`, `Azimuth`/`Azimute`, `Angulo`/`Ângulo`/`Dip`, `Depth`/`Profundidade` e `Z Toe` por aliases configurados.
- No O-PitDev, o `Ângulo planejado` vazio ou `-` e tratado como `0`, entao `Ângulo do talude` fica `90 - 0`.
- O vínculo é feito pelo `ID` normalizado. IDs duplicados, campos ausentes ou valores não numéricos interrompem a consolidação com erro explícito.
- A coluna `Z Toe` é obrigatória no plano combinado e todos os seus valores de linhas válidas devem ser numéricos.
- A ordem da tabela exportada segue a ordem do levantamento de campo. Somente IDs presentes nos dois arquivos entram na tabela; diferenças ficam documentadas no log do workbook e na interface.
- A saída tem as colunas `ID`, `Y`, `X`, `Z`, `Diâmetro`, `Azimute`, `Ângulo planejado`, `Ângulo do talude` e `Profundidade`.
- `Ângulo do talude = 90 - Ângulo planejado`, usando o valor configurado `pitdev.angle_reference_degrees`.
- O arquivo gerado é `CONSOLIDACAO_PROJETO_O-PITDEV.xlsx`, com as abas `CONSOLIDACAO_O-PITDEV` e `LOG_O-PITDEV`.

### Sugestão automática da cota do pé no O-PitDev

- Quando houver IDs do levantamento ausentes no plano, a interface calcula a sugestão da cota do pé a partir da coluna `Z Toe` do plano.
- A sugestão é a moda: o valor numérico que mais se repete entre as linhas válidas do documento.
- Em caso de empate, permanece o primeiro valor válido encontrado na ordem original do documento, garantindo comportamento determinístico.
- O campo de cota do pé é aberto já preenchido com essa sugestão; o usuário pode editar o valor e a subfuração antes de consolidar.
- A sugestão, a coluna de origem, a frequência e a quantidade de valores válidos ficam registradas no log técnico e no `LOG_O-PITDEV`.

### Organização somente do levantamento para O-PitDev

- A ação `Organizar somente o levantado` exige apenas o arquivo de campo `.csv` ou `.txt`. Antes de gerar, abre dois campos opcionais: `Cota do pé (m)` e `Subfuração (m)`.
- O plano planejado não é lido, validado nem solicitado nesse modo.
- A validação continua exigindo `ID`, `Y`, `X` e `Z` numéricos nas posições configuradas, aceitando uma quinta posição somente quando vazia.
- A saída preserva a ordem do levantamento e normaliza IDs numéricos conforme `normalizeIdValue` (por exemplo, `097` torna-se `97`); IDs textuais são preservados.
- Sugestão do plano: ao anexar o plano planejado, o formulário é pré-preenchido com a moda de `Z Toe` (cota do pé) e a moda de `Sub Drill` (subfuração). Linhas vazias de `Sub Drill` são ignoradas; em empate vale o primeiro valor do plano, como na sugestão de cota do pé. Sem coluna `Sub Drill` ou sem valores preenchidos, a subfuração fica vazia e vale `0`. Um `Sub Drill` negativo no plano interrompe a validação do plano.
- Campo `Diâmetro`: opcional. Ao anexar o plano, é pré-preenchido com a moda de `Diameter` do plano (em empate, o primeiro valor do plano). Informado, a saída acrescenta a coluna `diametro` logo após `Z`, com o valor digitado em todas as linhas, independentemente da cota do pé. Diâmetro vazio não gera a coluna. Diâmetro informado deve ser maior que zero.
- Os valores sugeridos podem ser alterados pelo usuário antes de organizar; o valor digitado é o que vale. Se o plano não puder ser lido, o motivo aparece no formulário e a organização do levantado continua disponível com os campos digitados.
- Cota do pé vazia: a saída contém somente `ID`, `Y`, `X` e `Z`; a subfuração informada nesse caso é ignorada.
- Cota do pé informada: a cota deve ser maior que zero (vírgula decimal aceita). A saída acrescenta `z_toe` (a cota do pé em todas as linhas), `subfuracao` (valor informado, ou `0` quando vazio; deve ser zero ou maior) e `profundidade = Z − z_toe + subfuracao`, com três casas decimais.
- Texto não numérico nos campos, cota do pé não positiva ou subfuração negativa interrompem a organização com mensagem explícita. Profundidade calculada igual ou menor que zero também interrompe a organização, sem gerar workbook.
- O log `LOG_LEVANTAMENTO_O-PITDEV` registra a cota do pé e a subfuração aplicadas, além da fórmula, quando a profundidade é calculada.
- A saída possui `ID`, `Y`, `X` e `Z` na aba `LEVANTAMENTO_O-PITDEV` e o log de origem na aba `LOG_LEVANTAMENTO_O-PITDEV`.
- O arquivo gerado é `LEVANTAMENTO_O-PITDEV_ORGANIZADO.xlsx`.

## Juntar projetos de desmonte em CSV

- O fluxo funciona separado dos fluxos MVV/RD e O-PitDev e processa os arquivos somente no navegador.
- O usuário pode importar dois ou mais arquivos `.csv`, sem limite definido pelo aplicativo. Novos arquivos entram no fim da lista; botões acessíveis de mover para cima ou para baixo definem explicitamente a ordem `Plano 1`, `Plano 2` e seguintes. Cada arquivo pode ser removido antes da geração.
- Todos os arquivos devem ter o mesmo cabeçalho, na mesma ordem, e exatamente uma coluna configurada como `Number`. Cada registro não vazio precisa ter a mesma quantidade de campos do cabeçalho.
- O parser aceita campos entre aspas, aspas escapadas e quebras de linha dentro de campos. Linhas completamente vazias são ignoradas.
- `Plano 1` mantém os valores de `Number` como recebidos. O plano na posição `n` recebe o acréscimo `(n - 1) × plan_merge.increment`, que por padrão é `10.000`.
- `Number` deve ser um inteiro seguro. Depois dos acréscimos, os valores de `Number` precisam continuar seguros e únicos; cabeçalhos incompatíveis, linhas malformadas, IDs inválidos ou colisões interrompem a geração com erro explícito.
- A saída preserva o cabeçalho, a ordem das colunas e das linhas, e os valores textuais das demais colunas. O único valor de célula alterado é `Number`. Um único cabeçalho é escrito, seguido pelas linhas de cada plano na ordem selecionada.
- O CSV exportado usa as opções configuradas de separador, aspas, quebra de linha e BOM. O link de download só aparece após a validação e geração bem-sucedidas.
- Nome de saída: `output.plan_merge_file_name` em `config.json`.

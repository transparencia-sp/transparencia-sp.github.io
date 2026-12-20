# Transparência SP — nota metodológica geral

Versão 1.4.0. Projeto independente de consulta a dados públicos. O portal não é órgão de controle, não certifica regularidade e não substitui documentos originais.

## Fontes e recortes
- TCESP: receitas e despesas por competência, exercício e órgão. Empenho, reforço, anulação, liquidação e pagamento são eventos distintos. Não somar fases como despesa total. Meses com registros não provam completude. Bases publicadas são verificadas por hash; importações locais podem alterar a visão.
- IBGE: IPCA mensal, tabela 1737, número-índice; estimativas 6579; Censo 2022, tabela 4714. Valores reais corrigidos por competência, sem interpolação de população ausente. Comparador anual original é aproximado e separado.
- TSE: despesas contratadas de candidatos em 2024, agregadas por município e natureza. Não abrangem necessariamente contas partidárias, despesas omitidas ou custo econômico da campanha. Não deduzir irregularidade da soma.
- BrasilAPI: consulta cadastral complementar por CNPJ numérico, sob demanda. Confirmar na Receita Federal. Cadastro atual não é histórico; capital social não equivale a patrimônio ou capacidade financeira.
- PNCP: editais por município/modalidade; contratos por CNPJ do órgão. Valores estimados, homologados, contratados e pagos não são equivalentes. Documentos originais devem ser cotejados. Nenhum vínculo automático com empenhos do TCESP.
- CGU: execução federal por local de destinação; isso não equivale necessariamente ao recebimento pela prefeitura. Restos a pagar pagos em campo separado. Beneficiários e planos de trabalho exigem consulta documental específica.
- Preços: amostra manual de resultados homologados com descrição e unidade compatíveis; estatística descritiva, não estimativa de sobrepreço.
- Perguntas: interpretação por regras locais, sem modelo generativo; cobertura dos exercícios carregados. Aproximações por nome de credor não comprovam objeto comprado.
- Relatórios: reprodução textual/tabular do recorte exibido; JSON e SHA-256 identificam o anexo, não certificam o PDF ou a fonte. Dados e controles podem não corresponder à última consulta externa; cotejar a resposta original.

## Operação
Atualizações diárias TCESP e rotinas complementares condicionadas à disponibilidade de fonte. Publicação automática de alterações de código separada das cargas. Erros não justificam preencher lacunas com zero. A página Situação das bases verifica disponibilidade e estrutura básica, não valida os documentos de origem.

## Privacidade e limitações
Consultas externas são iniciadas pelo visitante ou pelas rotinas públicas indicadas; o assistente e os relatórios são locais. Não há chave privada de API no código. CNPJ é enviado à BrasilAPI somente a pedido. O portal não deve ser usado para publicar dados pessoais desnecessários. Nenhuma inferência de fraude ou responsabilidade decorre dos indicadores isoladamente.

## Conferência
Fontes: https://transparencia.tce.sp.gov.br/ ; https://sidra.ibge.gov.br/ ; https://dadosabertos.tse.jus.br/ ; https://pncp.gov.br/ ; https://portaldatransparencia.gov.br/ ; https://www.gov.br/receitafederal/ . Consulte o histórico de execução do GitHub Actions e preserve os documentos originais.

## Auditoria funcional piloto
O workflow inclui teste de navegação em Chromium desktop e viewport móvel (não equivale a Safari/iOS), inicialização, abas, consultas, relatório e ficha de credor de Mendonça. O resultado fica registrado no artefato auditoria-mendonca. As rotinas TSE/CGU também tentam a primeira carga nas publicações de código, preservando os snapshots anteriores em falha. Não há garantia de disponibilidade externa ou de completude dos valores.

Os importadores reconhecem o campo de ano AA_ELEICAO do TSE (ou ANO_ELEICAO, sem ambiguidade) e variantes explícitas dos cabeçalhos CGU; campos não reconhecidos interrompem a extração. A auditoria fixa Ubuntu 24.04. O resumo de execução distingue falhas toleradas de sucesso real da extração.

A interface 1.4.0 separa indicadores financeiros dos módulos com parâmetros próprios e reorganiza navegação e manutenção local, sem alterar as fórmulas ou as fontes de dados.

## Tratamento de identificadores CGU fora do padrão (1.4.1)
Registros com código fora dos 12 dígitos previstos no dicionário oficial ou divergência entre código e ano são segregados; seus valores e contagens ficam em campo de controle por município, separado dos totais validados. A interface informa a cobertura parcial e os valores segregados para todos os anos. Não há preenchimento ou correção presumida. Valores monetários inválidos continuam interrompendo a extração.

## Expansão e cruzamento de fornecedores — 1.5.0
São José do Rio Preto: competências mensais TCESP a partir de 2024, com histórico progressivo e cobertura explicitada. Cruzamento por CNPJ numérico completo e dígitos verificadores, de 2 a 4 municípios por exercício, sem agrupamento por nome ou CPF. Utiliza os arquivos mensais com hash e, na ausência deles, a API de despesas. Preços unitários exigem itens e resultados homologados do PNCP, com identificação do fornecedor e da unidade compradora; os registros não são automaticamente associados aos pagamentos TCESP. Não se atribuem diferenças de valores à qualidade de gestão nem se conclui sobrepreço a partir de agregados.

## Correção do cruzamento (1.5.1)
O campo TCESP `id_fornecedor` pode conter `CNPJ - PESSOA JURÍDICA -` antes do número. A normalização reconhece esse prefixo e valida os dígitos verificadores, rejeitando CPF e identificadores ambíguos. A consulta permite competências e órgão; apresenta valores nominais, quantidade de eventos, falhas e totais sobre as competências comuns. Zero observado não é ausência de relação comercial. A auditoria compara os resultados da interface com a soma independente de dois arquivos mensais reais.

## Busca empresarial por nome (1.5.2)
O cadastro é gerado a partir dos arquivos mensais publicados, com validação de hash, competência e totais. Inclui apenas CNPJs numéricos válidos e nomes empresariais registrados pelo TCESP. A busca normaliza acentos e pontuação, mantém cada estabelecimento separado e exige seleção explícita. O cadastro cobre somente as competências indicadas em `coverage`; ausência de resultado não indica ausência de relações comerciais. A consulta por CNPJ continua independente do cadastro de nomes.

## Relatórios volumosos (1.5.3)
O limite de 60 mil células e 12 MB de JSON permanece para preservar a estabilidade do navegador. A interface indica a necessidade de restringir a consulta; não há truncamento silencioso. A auditoria verifica o limite quando aplicável e gera relatório de um mês, baixa o anexo JSON e confere o SHA-256 calculado independentemente. A impressão física não integra o teste.

## Cruzamento documental TCESP/CGU (1.6.0)
Para os mesmos municípios selecionados, apresenta-se quadro independente de emendas individuais por código SIAFI (dígitos 5–8 do identificador oficial) e nome registrado. O recorte é ano de proposição ou todos os anos; filtros de mês e órgão do TCESP não são aplicáveis. Exibe valores por estágio, códigos e ações, cobertura e registros segregados. Coincidência territorial não estabelece relação entre fornecedor e autor, nem vinculação de receitas/despesas. Não inclui emendas estaduais ou atribui autoria individual a emendas coletivas. Fonte: https://portaldatransparencia.gov.br/dicionario-de-dados/emendas-parlamentares

## Cobertura, comparabilidade e trilha documental — 1.7.0
- Uma competência sem registros carregados não equivale a movimentação zero. Os cartões e séries distinguem ausência de dados de valor zero observado. Os meses indicados são os que têm registros, não uma certificação de completude do TCESP. O filtro de órgão aplica-se às despesas; a receita permanece de todos os órgãos. A diferença receita menos empenho líquido só é calculada para todos os órgãos com mesmas competências observadas, e não constitui resultado orçamentário.
- As consultas de empresas admitem CNPJ completo válido (estabelecimento) ou raiz de oito dígitos (todos os estabelecimentos com CNPJs válidos nessa raiz). Toda alteração dos parâmetros invalida resultados anteriores; o cadastro por nome é auxiliar. Valores negativos de pagamento permanecem na soma.
- As listagens possuem filtros, ordenação e paginação; CSV e relatório utilizam todos os registros da consulta, não apenas a página exibida, respeitados os limites de segurança documentados. Os rótulos dos credores e indicadores fazem parte do relatório.
- A comparação territorial usa apenas competências mensais publicadas com hash e totais validados, comuns a todos os municípios selecionados. Não anualiza valores. População e IPCA são provenientes de séries IBGE datadas quando disponíveis; uma falha de atualização preserva séries válidas anteriores. A população de 2022 prioriza o Censo. Categorias por nome de credor e concentração são aproximações, não classificação contábil oficial.
- A triagem de eventos em sequência verifica datas válidas e valores acumulados do mesmo órgão, exercício e empenho; não associa automaticamente eventos de exercícios diferentes. Alertas de liquidação anterior ao empenho ou pagamento anterior à liquidação são sinais para cotejo com os documentos originais, não prova automática de irregularidade, dano ou fraude. Registros sem data inequívoca devem ser analisados à parte.
- Falhas das fontes complementares são explicitadas. Não há geração de dados fictícios para preencher lacunas. A automação inclui testes de núcleo, interface estática e regressão de navegador com exemplos sintéticos.

## Fotografia documental PNCP — 1.8.0
A automação consulta os serviços oficiais de publicação de contratações (pregão eletrônico, dispensa e inexigibilidade, por código IBGE da unidade) e de contratos por CNPJ do órgão municipal identificado nos editais (até seis por município por ciclo). A coleta prioriza o trimestre corrente e o anterior, ampliando progressivamente os editais para trimestres anteriores, em função do tempo disponível. Não abrange todos os órgãos, modalidades ou exercícios, nem itens, fornecedores, aditivos ou anexos automaticamente. Contratos de um CNPJ podem abranger várias unidades. O vínculo com os pagamentos TCESP não é inferido.
Cada partição identifica o filtro, data inicial/final de publicação, data da extração, contagem e registros; a automação verifica a paginação, contagens, duplicidades, identidade, município/modalidade ou CNPJ do órgão e datas. Uma falha, limite ou resposta incoerente não substitui os dados previamente validados. A interface distingue cobertura parcial, zero localizado em dias consultados e ausência de cobertura; mostra tentativas falhas e links oficiais. A extração é uma fotografia, não uma certificação de completude ou atualização em tempo real, sobretudo no dia corrente. As consultas antigas válidas são preservadas.

### Fonte complementar: Compras.gov.br

A coleta independente em `updates/compras-pncp/<município>.json` utiliza a API oficial de contratações da Lei 14.133 (`https://dadosabertos.compras.gov.br/modulo-contratacoes/1_consultarContratacoes_PNCP_14133`), com município IBGE, UF, data de publicação PNCP e modalidade. Os códigos próprios 5, 6 e 7 são consultados e os registros são validados pelos códigos PNCP 6 (pregão eletrônico), 8 (dispensa) e 9 (inexigibilidade); pregões presenciais são excluídos após validar a paginação. A quantidade devolvida pela API e o total efetivamente selecionado são preservados separadamente. Não se mesclam as duas fontes, não se presume completude do PNCP, nem se infere ausência de contratações quando não há cobertura. A base complementar inclui apenas editais, não contratos. Validação HTTPS obrigatória; falhas de certificado interrompem a fonte sem importar dados não autenticados.

## Trilha documental do cruzamento de fornecedores (1.9.0)

A consulta por CNPJ completo ou raiz apresenta pagamentos mês a mês e preserva a distinção entre competências consultadas e indisponíveis. Órgão Câmara é filtro explícito, com normalização de acentos. O anexo JSON inclui parâmetros, competências comuns, fontes, SHA-256 dos bytes recebidos (conferido contra o manifesto nas bases publicadas), datas, contagens e lançamentos do CNPJ, em centavos inteiros. O CSV contém os lançamentos individuais, não apenas os pagamentos líquidos. As respostas sob demanda têm hash calculado no navegador após o recebimento, sem certificado de completude, autoria ou autenticidade adicional. Não são mescladas com os dados locais nem com pagamentos federais.

## Esfera administrativa nas licitações publicadas (1.9.1)

A localização IBGE da unidade não identifica sua esfera administrativa. A fotografia publicada passa a filtrar somente pela esfera declarada no registro (M, E, F ou não identificada), antes de paginar. A contagem de todas as esferas permanece visível, assim como a cobertura temporal independente do filtro. A API direta continua sem filtro por esfera; a consulta de contratos continua vinculada ao CNPJ informado.

A publicação de alterações de código reutiliza as bases já persistidas, evitando repetir as consultas externas em cada mudança de interface. A coleta permanece habilitada na rotina diária e na execução manual.

### Relatórios PDF diretos e radar de fornecedores (v1.10.0)

O botão de relatório abre uma prévia documental e oferece PDF A4 diretamente no navegador, além da impressão e do anexo JSON. São incluídos filtros, indicadores, conteúdo textual, tabelas, fontes e SHA-256 do JSON. Tabelas largas utilizam orientação paisagem; cabeçalhos são repetidos quando a tabela atravessa páginas. Os dados não passam por servidor de geração de PDF. O PDF não é assinado digitalmente; a impressão e o CSV são alternativas para recortes muito grandes. Gráficos não são incorporados; caracteres fora da codificação das fontes PDF padrão aparecem como códigos Unicode, preservados no JSON. A consulta principal TCESP exporta todas as linhas do recorte dentro do limite de 60 mil células; demais módulos respeitam o que está exibido.

Na aba de cruzamento, o radar procura CNPJs válidos (completos ou raízes) com pagamentos positivos em pelo menos dois municípios selecionados, sem exigir um fornecedor previamente conhecido. Considera exclusivamente competências publicadas com SHA-256 conferido e validadas em todos os municípios; não consulta a API ao vivo. Valores líquidos, em centavos, incluem estornos. Pagamento positivo identifica presença mesmo se o saldo líquido for zero; valor negativo isolado não estabelece presença. O filtro visual apresenta até 100 registros e os anexos CSV e JSON abrangem o resultado integral identificado; o JSON inclui as fontes e hashes de cada competência. Clicar no identificador preenche a consulta detalhada. Não é prova de relação entre pessoas, origem de recursos ou irregularidade.

### Raio-X do empenho, comparação de credores e gráficos nos relatórios (v1.11.0)

O Raio-X, em Sinais de auditoria, localiza o número exato do empenho no exercício carregado, preservando zeros iniciais e separando órgão e identificação do credor. A ficha de credor e a tabela de ciclos com sinais documentais levam diretamente ao Raio-X. O quadro mostra empenhado, reforços, anulações, empenho líquido, liquidado, pago e todos os eventos, inclusive negativos, duplicatas e datas não validadas. Outros eventos ficam na trilha sem entrar nos totais desses cinco estágios. O empenho líquido é empenhado + reforço − anulação conforme a convenção de sinais já utilizada no portal. Os saldos não comprovam exigibilidade ou eventual dano. Identificadores não empresariais são omitidos no novo quadro e seu CSV. O relatório específico e o CSV abrangem o recorte do empenho na base local.

A movimentação de credores, em Comparar anos, carrega os exercícios da base histórica e das competências publicadas disponíveis sem solicitar atualização ao vivo do TCESP. Compara exclusivamente os meses em que ambos os exercícios apresentam registros do órgão selecionado. Aceita CNPJ completo ou raiz, preserva estornos e registra a cobertura e as marcas disponíveis de atualização/importação local. As diferenças líquidas são nominais. A participação utiliza pagamentos positivos do CNPJ divididos pelos pagamentos positivos a todos os CNPJs válidos do recorte, sem misturar estornos no denominador. Presença é definida por pelo menos um pagamento positivo; não infere existência, início ou término de contrato. Os resultados integrais têm anexos JSON/CSV; o PDF reflete o resultado filtrado exibido, até 100 linhas. A base local não constitui comprovação de completude, e os indicadores não constituem imputação de irregularidade.

Os PDFs da visão geral agora incluem gráficos vetoriais de pagamentos líquidos mensais e dos até oito maiores credores (ou empenhos na consulta individual). Utilizam os mesmos filtros e números do painel, distinguem valores negativos e competências indisponíveis, e registram as séries no anexo JSON. Não reproduzem todos os gráficos interativos do portal.

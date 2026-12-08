import { asText, isBlank } from './utils.js?v=20261208-matched-export-3';

// Filtro da exportação "somente furos com correspondência Y_RD".
// Não lê arquivos nem gera workbook: recebe as linhas já consolidadas e devolve o subconjunto escolhido.

export const MATCHED_EXPORT_EMPTY_CODE = 'matched_export_empty';

const PLANNED_ORIGIN = 'planned';
const ADDED_ORIGIN = 'added';

function normalizeType(value) {
  return asText(value).trim().toLowerCase();
}

export function resolveMatchedExportOptions(config, selection = {}) {
  const settings = config.matched_export;
  if (!settings) throw new Error('Configuração ausente: matched_export');

  const typeMode = selection.typeMode ?? settings.default_type_mode;
  const modeConfig = settings.type_modes?.[typeMode];
  if (!modeConfig) {
    throw new Error(`Configuração inválida: tipo de furo da exportação filtrada (${typeMode})`);
  }

  const includeAdded = selection.includeAdded ?? settings.default_include_added;
  if (typeof includeAdded !== 'boolean') {
    throw new Error('Configuração inválida: a inclusão dos furos Added deve ser verdadeira ou falsa');
  }

  const suffixes = [modeConfig.file_suffix, includeAdded ? settings.added_file_suffix : null].filter(Boolean);
  return {
    typeMode,
    typeValues: [...modeConfig.types],
    includeAdded,
    matchField: settings.match_field,
    typeField: settings.type_field,
    fileName: `${[settings.file_name_prefix, ...suffixes].join('_')}.xlsx`,
  };
}

// consolidated: { consolidatedRows, rowOrigins } vindo de buildConsolidatedRows.
// Regras (SPEC.md, "Exportação filtrada por Y_RD"):
// - planejado: entra somente com Y_RD preenchido e Type igual a um dos tipos escolhidos;
// - Added: entra somente quando includeAdded é verdadeiro;
// - a ordem do consolidado é preservada.
export function filterMatchedConsolidatedRows({ consolidatedRows, rowOrigins }, options) {
  if (!Array.isArray(consolidatedRows) || !Array.isArray(rowOrigins) || consolidatedRows.length !== rowOrigins.length) {
    throw new Error('Origem das linhas consolidadas incompatível com a exportação filtrada');
  }

  const allowedTypes = new Set(options.typeValues.map(normalizeType));
  const counts = {
    plannedTotal: 0,
    plannedUnmatched: 0,
    plannedTypeExcluded: 0,
    plannedIncluded: 0,
    addedAvailable: 0,
    addedIncluded: 0,
  };
  const rows = [];

  consolidatedRows.forEach((row, index) => {
    const origin = rowOrigins[index];
    if (origin === ADDED_ORIGIN) {
      counts.addedAvailable += 1;
      if (options.includeAdded) {
        counts.addedIncluded += 1;
        rows.push(row);
      }
      return;
    }
    if (origin !== PLANNED_ORIGIN) {
      throw new Error(`Origem desconhecida na linha ${index + 1} da consolidação`);
    }

    counts.plannedTotal += 1;
    if (isBlank(row[options.matchField])) {
      counts.plannedUnmatched += 1;
      return;
    }
    if (!allowedTypes.has(normalizeType(row[options.typeField]))) {
      counts.plannedTypeExcluded += 1;
      return;
    }
    counts.plannedIncluded += 1;
    rows.push(row);
  });

  if (rows.length === 0) {
    const error = new Error('Nenhum furo atende ao filtro escolhido. Nada foi gerado.');
    error.code = MATCHED_EXPORT_EMPTY_CODE;
    throw error;
  }

  return { rows, counts: { ...counts, exportedCount: rows.length } };
}

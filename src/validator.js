import { asText, dipNumber, getPitdevFieldPositions, headerIndexMap, isBlank, normalizeHoleKey, toNumber } from './utils.js?v=20261217-rd-ignore-1';

function normalizeDescriptor(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function createValidationError(code, details, fallbackMessage) {
  const error = new Error(fallbackMessage || code);
  error.code = code;
  error.details = details || {};
  return error;
}

export function detectMvvWorkbookProfile(rawMvv, config) {
  const profiles = config.input?.workbook_profiles?.unsupported || [];
  const sheetNames = rawMvv.sheetNames || [rawMvv.sheetName];
  const normalizedSheetNames = new Set(sheetNames.filter(Boolean).map(normalizeDescriptor));
  const normalizedHeaders = new Set((rawMvv.headers || []).map(normalizeDescriptor));

  return profiles.find((profile) => {
    const requiredSheets = profile.required_sheet_names || [];
    const requiredHeaders = profile.required_headers || [];
    return requiredSheets.every((sheetName) => normalizedSheetNames.has(normalizeDescriptor(sheetName)))
      && requiredHeaders.every((header) => normalizedHeaders.has(normalizeDescriptor(header)));
  }) || null;
}

function throwUnsupportedWorkbookProfile(rawMvv, config, missingColumns) {
  const profile = detectMvvWorkbookProfile(rawMvv, config);
  if (!profile) return;

  const details = {
    fileName: rawMvv.fileName || 'arquivo selecionado',
    profileLabel: profile.label || profile.key || 'formato não compatível',
    missingColumns,
  };
  throw createValidationError(
    'unsupported_workbook_profile',
    details,
    `Unsupported workbook profile ${details.profileLabel}: ${details.fileName}`,
  );
}

export function validateMvvSource(rawMvv, config) {
  const headers = rawMvv.headers;
  const requiredHeaders = config.columns.mvv;
  const requiredRowColumns = config.validation.mvv_required_row_columns;
  const numericFields = new Set(config.validation.mvv_numeric_fields);
  const allowEmptyRows = Boolean(config.validation.allow_empty_rows);

  const indexMap = headerIndexMap(headers);
  const missing = requiredHeaders.filter((header) => !indexMap.has(header));
  if (missing.length) {
    throwUnsupportedWorkbookProfile(rawMvv, config, missing);
    throw createValidationError(
      'missing_mvv_columns',
      { missingColumns: missing },
      `Missing MVV columns: ${missing.join(', ')}`,
    );
  }

  let rowCount = 0;
  for (const row of rawMvv.rows) {
    if (row.blank) {
      if (allowEmptyRows) continue;
      throw new Error(`Empty MVV row found at line ${row.sourceRow}`);
    }
    rowCount += 1;
    const context = `MVV linha ${row.sourceRow}`;
    if (isBlank(row.values[indexMap.get('ID')])) {
      throw new Error(`${context}: missing ID`);
    }
    for (const column of requiredRowColumns) {
      const value = row.values[indexMap.get(column)];
      if (column === 'Dip') {
        dipNumber(value, context, column);
        continue;
      }
      if (isBlank(value)) {
        throw new Error(`${context}: missing required field ${column}`);
      }
      if (numericFields.has(column)) {
        toNumber(value, context, column);
      }
    }
  }

  if (rowCount === 0 && config.validation.fail_on_missing_mvv_rows) {
    throw new Error('MVV has no data rows');
  }

  return { rowCount, headerCount: headers.length, indexMap };
}

export function validateMvvPlanSource(rawMvv, config) {
  const headers = rawMvv.headers;
  const requiredHeaders = config.columns.mvv_plan;
  const requiredRowColumns = config.validation.mvv_plan_required_row_columns;
  const numericFields = new Set(config.validation.mvv_plan_numeric_fields);
  const allowEmptyRows = Boolean(config.validation.allow_empty_rows);

  const indexMap = headerIndexMap(headers);
  const missing = requiredHeaders.filter((header) => !indexMap.has(header));
  if (missing.length) {
    throwUnsupportedWorkbookProfile(rawMvv, config, missing);
    throw createValidationError(
      'missing_mvv_plan_columns',
      { missingColumns: missing },
      `Missing MVV plan columns: ${missing.join(', ')}`,
    );
  }

  let rowCount = 0;
  for (const row of rawMvv.rows) {
    if (row.blank) {
      if (allowEmptyRows) continue;
      throw new Error(`Empty MVV row found at line ${row.sourceRow}`);
    }
    rowCount += 1;
    const context = `MVV linha ${row.sourceRow}`;
    if (isBlank(row.values[indexMap.get('ID')])) {
      throw new Error(`${context}: missing ID`);
    }
    for (const column of requiredRowColumns) {
      const value = row.values[indexMap.get(column)];
      if (column === 'Dip') {
        dipNumber(value, context, column);
        continue;
      }
      if (isBlank(value)) {
        throw new Error(`${context}: missing required field ${column}`);
      }
      if (numericFields.has(column)) {
        toNumber(value, context, column);
      }
    }
    for (const column of numericFields) {
      const value = row.values[indexMap.get(column)];
      if (!isBlank(value)) {
        if (column === 'Dip') dipNumber(value, context, column);
        else toNumber(value, context, column);
      }
    }
  }

  if (rowCount === 0 && config.validation.fail_on_missing_mvv_rows) {
    throw new Error('MVV has no data rows');
  }

  return { rowCount, headerCount: headers.length, indexMap };
}

export function validateRdSource(rawRd, config) {
  const expectedFields = config.input.rd_expected_fields;
  const allowedPrefixes = config.matching.strip_prefixes;
  const ignoredIds = new Set(config.matching.rd_ignored_ids);
  const numericFields = config.validation.rd_numeric_fields || ['Y_RD', 'X_RD', 'Z_RD'];
  const allowEmptyRows = Boolean(config.validation.allow_empty_rows);

  let rowCount = 0;
  const warnings = [];
  for (const row of rawRd.rows) {
    if (row.blank) {
      if (allowEmptyRows) continue;
      throw new Error(`Empty RD row found at line ${row.sourceLine}`);
    }

    rowCount += 1;
    if (row.values.length !== expectedFields) {
      if (config.validation.fail_on_bad_rd_rows) {
        throw new Error(`RD line ${row.sourceLine}: expected ${expectedFields} fields, found ${row.values.length}`);
      }
      continue;
    }

    const context = `RD line ${row.sourceLine}`;
    const id = asText(row.values[0]);
    if (!id) {
      throw new Error(`${context}: missing ID_RD`);
    }
    if (ignoredIds.has(id)) {
      // ID listado em matching.rd_ignored_ids: a linha e desconsiderada por configuracao, com aviso visivel.
      warnings.push({ code: 'rd_ignored_by_config', line: row.sourceLine, value: id });
      continue;
    }
    if (!isBlank(row.values[1])) {
      // Texto no segundo campo (ex.: "d", "Piquete") nao altera o registro: e ignorado e registrado como aviso.
      warnings.push({ code: 'rd_ignored_second_field', line: row.sourceLine, value: asText(row.values[1]) });
    }
    if (!allowedPrefixes.some((prefix) => id.startsWith(prefix))) {
      throw new Error(`${context}: invalid prefix in ID_RD -> ${id}`);
    }
    if (config.validation.fail_on_unparseable_coordinates) {
      for (const [index, fieldName] of [[2, numericFields[0]], [3, numericFields[1]], [4, numericFields[2]]]) {
        toNumber(row.values[index], context, fieldName);
      }
    }
  }

  return { rowCount, warnings };
}

function resolveConfiguredHeader(indexMap, aliases, label) {
  const header = aliases.find((candidate) => indexMap.has(candidate));
  if (!header) {
    throw new Error(`Plano O-PitDev: missing required column ${label} (${aliases.join(' / ')})`);
  }
  return indexMap.get(header);
}

export function validatePitdevFieldSource(rawField, config) {
  const allowedFieldCounts = new Set(config.input.pitdev_field_allowed_field_counts);
  const trailingEmptyFields = Number(config.input.pitdev_field_trailing_empty_fields || 0);
  const numericFields = config.validation.pitdev_field_numeric_fields;
  const positions = getPitdevFieldPositions(config);
  const positionByField = {
    ID: positions.id,
    Y: positions.y,
    X: positions.x,
    Z: positions.z,
  };
  const seen = new Set();
  let rowCount = 0;

  for (const row of rawField.rows) {
    if (row.blank) continue;
    rowCount += 1;
    if (!allowedFieldCounts.has(row.values.length)) {
      throw new Error(`Levantamento linha ${row.sourceLine}: esperados ${[...allowedFieldCounts].join(' ou ')} campos, encontrados ${row.values.length}`);
    }

    const trailing = row.values.slice(-trailingEmptyFields);
    if (row.values.length > 4 && trailing.some((value) => !isBlank(value))) {
      throw new Error(`Levantamento linha ${row.sourceLine}: a coluna adicional deve estar vazia`);
    }

    const context = `Levantamento linha ${row.sourceLine}`;
    const id = asText(row.values[positions.id]);
    if (!id) throw new Error(`${context}: missing ID`);
    const holeKey = normalizeHoleKey(id, []);
    if (seen.has(holeKey)) throw new Error(`${context}: duplicate ID ${id}`);
    seen.add(holeKey);

    numericFields.forEach((field) => {
      const position = positionByField[field];
      if (!Number.isInteger(position)) throw new Error(`Configuração inválida: posição do campo ${field}`);
      toNumber(row.values[position], context, field);
    });
  }

  if (rowCount === 0) throw new Error('Levantamento de campo sem linhas validas');
  return { rowCount, seenHoleKeys: seen };
}

export function validatePitdevPlanSource(rawPlan, config) {
  const indexMap = headerIndexMap(rawPlan.headers);
  const configured = config.pitdev.plan_columns;
  const toeSuggestionConfig = config.pitdev.toe_suggestion;
  const toeSuggestionField = toeSuggestionConfig?.source_field;
  if (!toeSuggestionField || !Array.isArray(configured[toeSuggestionField]) || !configured[toeSuggestionField].length) {
    throw new Error('Configuração inválida: coluna de sugestão da cota do pé no plano O-PitDev');
  }
  const columns = {
    id: resolveConfiguredHeader(indexMap, configured.id, 'ID'),
    diameter: resolveConfiguredHeader(indexMap, configured.diameter, 'Diâmetro'),
    azimuth: resolveConfiguredHeader(indexMap, configured.azimuth, 'Azimute'),
    angle: resolveConfiguredHeader(indexMap, configured.angle, 'Ângulo planejado'),
    depth: resolveConfiguredHeader(indexMap, configured.depth, 'Profundidade'),
    [toeSuggestionField]: resolveConfiguredHeader(indexMap, configured[toeSuggestionField], 'Z Toe'),
  };
  // Sub Drill é opcional no plano: sem a coluna, a sugestão de subfuração não é calculada.
  const subdrillHeader = (configured.subdrill || []).find((candidate) => indexMap.has(candidate));
  const subdrillColumn = subdrillHeader === undefined ? null : indexMap.get(subdrillHeader);
  const seen = new Set();
  let rowCount = 0;

  for (const row of rawPlan.rows) {
    if (row.blank) continue;
    rowCount += 1;
    const context = `Plano linha ${row.sourceRow}`;
    if (subdrillColumn !== null && !isBlank(row.values[subdrillColumn])) {
      const subdrill = toNumber(row.values[subdrillColumn], context, 'subdrill');
      if (subdrill < 0) throw new Error(`${context}: subfuração do plano não pode ser negativa`);
    }
    const id = asText(row.values[columns.id]);
    if (!id) throw new Error(`${context}: missing ID`);
    const holeKey = normalizeHoleKey(id, []);
    if (seen.has(holeKey)) throw new Error(`${context}: duplicate ID ${id}`);
    seen.add(holeKey);

    for (const [field, column] of Object.entries(columns).slice(1)) {
      if (field === 'angle') dipNumber(row.values[column], context, field);
      else toNumber(row.values[column], context, field);
    }
  }

  if (rowCount === 0) throw new Error('Plano de perfuração sem linhas validas');
  return { rowCount, indexMap, columns, subdrillColumn, seenHoleKeys: seen };
}

function parseStrictOptionalNumber(value, label) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().replace(',', '.');
  if (!normalized) return null;
  const number = Number(normalized);
  if (!Number.isFinite(number)) throw new Error(`${label} inválida: "${value}"`);
  return number;
}

// Valida as opções de "Organizar somente o levantado".
// Diâmetro vazio => coluna diametro ausente; informado => coluna diametro com o valor.
// Cota do pé vazia => sem colunas de profundidade (a subfuração informada é ignorada).
// Subfuração vazia => 0 (config.pitdev.field_only.default_subdrilling).
export function validatePitdevFieldOnlyOptions(rawOptions, config) {
  const fieldOnlyConfig = config?.pitdev?.field_only;
  const defaultSubdrilling = Number(fieldOnlyConfig?.default_subdrilling);
  if (!Number.isFinite(defaultSubdrilling) || defaultSubdrilling < 0) {
    throw new Error('Configuração inválida: pitdev.field_only.default_subdrilling');
  }

  const diameter = parseStrictOptionalNumber(rawOptions?.diameter, 'Diâmetro');
  if (diameter !== null && diameter <= 0) throw new Error('Diâmetro deve ser maior que zero');

  const toe = parseStrictOptionalNumber(rawOptions?.toeElevation, 'Cota do pé');
  if (toe === null) return { toeElevation: null, subdrilling: null, diameter };
  if (toe <= 0) throw new Error('Cota do pé deve ser maior que zero');

  const subdrilling = parseStrictOptionalNumber(rawOptions?.subdrilling, 'Subfuração');
  const resolvedSubdrilling = subdrilling === null ? defaultSubdrilling : subdrilling;
  if (resolvedSubdrilling < 0) throw new Error('Subfuração deve ser zero ou maior');

  return { toeElevation: toe, subdrilling: resolvedSubdrilling, diameter };
}

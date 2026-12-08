import { readMvvFile, readPitdevFieldFile, readPitdevPlanFile, readRdFile } from './reader.js?v=20261208-matched-export-4';
import { validateMvvPlanSource, validateMvvSource, validatePitdevFieldOnlyOptions, validatePitdevFieldSource, validatePitdevPlanSource, validateRdSource } from './validator.js?v=20261208-matched-export-4';
import { buildConsolidatedRows, buildMvvPlanRows, buildMvvRows, buildPitdevFieldOnlyRows, buildPitdevRows, buildRdIdWarnings, buildRdOnlyRows, buildRdRows, buildRdSkippedWarnings, deduplicateRdRows, partitionImportableHoleRows, resolveRdOnlyExportMode, suggestPitdevDiameter, suggestPitdevSubdrilling, suggestPitdevToeElevation } from './processor.js?v=20261208-matched-export-4';
import { createMvvPlanWorkbookBuffer, createPitdevFieldOnlyWorkbookBuffer, createPitdevWorkbookBuffer, createRdOnlyWorkbookBuffer, createWorkbookBuffer } from './writer.js?v=20261208-matched-export-4';
import { filterMatchedConsolidatedRows, resolveMatchedExportOptions } from './matched_export.js?v=20261208-matched-export-4';

// matchedExport (opcional): { typeMode, includeAdded } escolhidos na interface.
// Sem ele, gera a consolidação completa. Com ele, o CONSOLIDADO_FINAL recebe somente as linhas filtradas;
// RD_TRATADA e LOG_VALIDACAO continuam completos, e o log registra o filtro aplicado.
export async function runPipeline({ config, mvvFile, rdFile, unplannedDepthOptions = null, matchedExport = null }) {
  const rawMvv = await readMvvFile(mvvFile, config);
  const rawRd = await readRdFile(rdFile, config);

  const mvvValidation = validateMvvSource(rawMvv, config);
  const rdValidation = validateRdSource(rawRd, config);

  const mvvRows = buildMvvRows(rawMvv, config, mvvValidation);
  const mvvKeys = new Set(mvvRows.map((row) => row.holeKey));
  const rdRows = buildRdRows(rawRd, config, mvvKeys);
  const { treatedRows, selected, dualPrefixCount } = deduplicateRdRows(rdRows, config);
  const { consolidatedRows, summary, rowOrigins } = buildConsolidatedRows(mvvRows, selected, rdValidation.rowCount, dualPrefixCount, config, unplannedDepthOptions);

  let outputRows = consolidatedRows;
  let outputFileName = config.output.file_name;
  let matchedExportSummary = null;
  if (matchedExport) {
    const options = resolveMatchedExportOptions(config, matchedExport);
    const filtered = filterMatchedConsolidatedRows({ consolidatedRows, rowOrigins }, options);
    outputRows = filtered.rows;
    outputFileName = options.fileName;
    matchedExportSummary = {
      typeModes: options.typeModes,
      typeValues: options.typeValues,
      includeAdded: options.includeAdded,
      matchField: options.matchField,
      fileName: options.fileName,
      counts: filtered.counts,
    };
  }

  const enrichedSummary = {
    ...summary,
    rdWarnings: [
      ...rdValidation.warnings,
      ...buildRdIdWarnings(rdRows, selected),
      ...buildRdSkippedWarnings(summary.rdSkippedRows),
    ],
    mode: 'consolidated',
    outputColumns: config.columns.consolidated,
    sheetName: config.output.sheets.consolidated,
    ...(matchedExportSummary ? { matchedExport: matchedExportSummary } : {}),
  };

  const metadata = {
    runId: new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '_'),
    generatedAt: new Date().toISOString(),
    configPath: 'config.json',
    outputPath: outputFileName,
  };

  const buffer = await createWorkbookBuffer({ config, consolidatedRows: outputRows, rdTreatedRows: treatedRows, summary: enrichedSummary, metadata });
  return { buffer, summary: enrichedSummary, metadata };
}

export async function runMvvPlanPipeline({ config, mvvFile }) {
  const rawMvv = await readMvvFile(mvvFile, config);
  const mvvValidation = validateMvvPlanSource(rawMvv, config);
  const mvvPlanRows = buildMvvPlanRows(rawMvv, config, mvvValidation);
  const buffer = await createMvvPlanWorkbookBuffer({ config, mvvPlanRows });

  return {
    buffer,
    summary: {
      mode: 'mvv_only',
      mvvCount: mvvPlanRows.length,
      outputColumns: config.columns.mvv_plan,
      sheetName: config.output.sheets.mvv_plan,
    },
  };
}

export async function runRdOnlyPipeline({ config, rdFile, toeElevation, subdrilling = 0, exportMode = null }) {
  const modeConfig = resolveRdOnlyExportMode(config, exportMode);
  const includesDepth = Boolean(modeConfig.requires_depth_parameters);
  const toe = Number(toeElevation);
  const sub = Number(subdrilling);
  if (includesDepth && (!Number.isFinite(toe) || !Number.isFinite(sub) || sub < 0)) {
    throw new Error('Invalid toe elevation or subdrilling');
  }

  const rawRd = await readRdFile(rdFile, config);
  const rdValidation = validateRdSource(rawRd, config);
  const rdRows = buildRdRows(rawRd, config);
  const { treatedRows, selected, dualPrefixCount } = deduplicateRdRows(rdRows, config);
  const { importable, skipped } = partitionImportableHoleRows(treatedRows);
  const rdOnlyRows = buildRdOnlyRows(importable, config, toe, sub, modeConfig.key);
  const summary = {
    mode: 'rd_only',
    exportMode: modeConfig.key,
    includesDepth,
    rdRawCount: rdValidation.rowCount,
    rdWarnings: [
      ...rdValidation.warnings,
      ...buildRdIdWarnings(rdRows, selected),
      ...buildRdSkippedWarnings(skipped),
    ],
    rdUniqueCount: treatedRows.length,
    rdSkippedRows: skipped,
    rdSkippedCount: skipped.length,
    dualPrefixCount,
    discardedRdCount: rdRows.length - treatedRows.length,
    ...(includesDepth ? { toeElevation: toe, subdrilling: sub } : {}),
    outputColumns: modeConfig.columns,
    sheetName: config.output.sheets.executed,
  };

  const buffer = await createRdOnlyWorkbookBuffer({ config, rdOnlyRows, columns: modeConfig.columns });

  return { buffer, summary };
}

export async function runPitdevPipeline({ config, fieldFile, planFile, auxiliaryOptions = null }) {
  const rawField = await readPitdevFieldFile(fieldFile, config);
  const rawPlan = await readPitdevPlanFile(planFile, config);
  const fieldValidation = validatePitdevFieldSource(rawField, config);
  const planValidation = validatePitdevPlanSource(rawPlan, config);
  const toeSuggestion = suggestPitdevToeElevation(rawPlan, planValidation, config);
  const processed = buildPitdevRows(rawField, rawPlan, fieldValidation, planValidation, config, auxiliaryOptions, toeSuggestion);
  const metadata = {
    runId: new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '').replace('T', '_'),
    generatedAt: new Date().toISOString(),
    fieldFile: rawField.fileName,
    planFile: rawPlan.fileName,
    planSheet: rawPlan.sheetName,
    angleFormula: processed.summary.angleFormula,
    suggestedToeElevation: toeSuggestion.value,
    suggestedToeFrequency: toeSuggestion.frequency,
    suggestedToeValidCount: toeSuggestion.validCount,
    suggestedToeColumn: toeSuggestion.sourceColumn,
    suggestedToeTieBreak: toeSuggestion.tieBreak,
    outputPath: config.output.pitdev_file_name,
  };

  const buffer = await createPitdevWorkbookBuffer({
    config,
    pitdevRows: processed.rows,
    summary: processed.summary,
    metadata,
  });

  return { buffer, summary: processed.summary, metadata };
}

// Sugestões de cota do pé (moda de Z Toe) e subfuração (moda de Sub Drill) do plano, para pré-preencher o formulário.
export async function readPitdevPlanSuggestion({ config, planFile }) {
  const rawPlan = await readPitdevPlanFile(planFile, config);
  const planValidation = validatePitdevPlanSource(rawPlan, config);
  return {
    planFile: rawPlan.fileName,
    toeElevation: suggestPitdevToeElevation(rawPlan, planValidation, config),
    subdrilling: suggestPitdevSubdrilling(rawPlan, planValidation, config),
    diameter: suggestPitdevDiameter(rawPlan, planValidation, config),
  };
}

export async function runPitdevFieldOnlyPipeline({ config, fieldFile, fieldOnlyOptions = null, planSuggestion = null }) {
  const options = validatePitdevFieldOnlyOptions(fieldOnlyOptions, config);
  const rawField = await readPitdevFieldFile(fieldFile, config);
  const fieldValidation = validatePitdevFieldSource(rawField, config);
  const processed = buildPitdevFieldOnlyRows(rawField, fieldValidation, config, options);
  const metadata = {
    runId: new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '').replace('T', '_'),
    generatedAt: new Date().toISOString(),
    fieldFile: rawField.fileName,
    toeElevation: processed.summary.toeElevation,
    subdrilling: processed.summary.subdrilling,
    planSuggestion,
    outputPath: config.output.pitdev_field_only_file_name,
  };

  const buffer = await createPitdevFieldOnlyWorkbookBuffer({
    config,
    pitdevFieldOnlyRows: processed.rows,
    columns: processed.summary.outputColumns,
    summary: processed.summary,
    metadata,
  });

  return { buffer, summary: processed.summary, metadata };
}

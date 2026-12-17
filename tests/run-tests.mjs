import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildConsolidatedRows, buildMvvPlanRows, buildMvvRows, buildPitdevFieldOnlyRows, buildPitdevRows, buildRdIdWarnings, buildRdOnlyRows, buildRdRows, buildRdSkippedWarnings, deduplicateRdRows, partitionImportableHoleRows, suggestPitdevDiameter, suggestPitdevSubdrilling, suggestPitdevToeElevation } from '../src/processor.js';
import { detectMvvWorkbookProfile, validateMvvPlanSource, validateMvvSource, validatePitdevFieldOnlyOptions, validatePitdevPlanSource, validateRdSource } from '../src/validator.js';
import { readRdFile } from '../src/reader.js';
import { getNumericFormatForHeader } from '../src/writer.js';
import { normalizeHoleKey } from '../src/utils.js';
import { parsePlanCsvText } from '../src/plan_merge_reader.js';
import { validatePlanMergeSources } from '../src/plan_merge_validator.js';
import { mergePlanRows } from '../src/plan_merge_processor.js';
import { serializePlanCsv } from '../src/plan_merge_writer.js';
import { filterMatchedConsolidatedRows, MATCHED_EXPORT_EMPTY_CODE, MATCHED_EXPORT_NO_TYPE_CODE, resolveMatchedExportOptions } from '../src/matched_export.js';

const projectConfig = JSON.parse(readFileSync(new URL('../config.json', import.meta.url), 'utf8'));
const pitdevFieldPositions = { id: 0, y: 1, x: 2, z: 3 };

const config = {
  matching: {
    prefix_priority: ['L-', 'L_', 'E-'],
    strip_prefixes: ['L-', 'E-', 'L_'],
    prefer_first_within_same_prefix: true,
    unplanned_import: {
      id_field: 'ID',
      description_field: 'Descricao',
      description_value: 'Added',
      geometry_field: 'Geometry',
      geometry_reference_x_field: 'X Collar',
      geometry_reference_y_field: 'Y Collar',
      geometry_suffix: '-Apropriado',
      x_collar_field: 'X Collar',
      x_source_field: 'X_RD',
      y_collar_field: 'Y Collar',
      y_source_field: 'Y_RD',
      z_collar_field: 'Z Collar',
      z_source_field: 'Z_RD',
      toe_field: 'Z Toe',
      subdrilling_field: 'Sub Drill',
      depth_field: 'Depth',
      secondary_depth_field: 'Profundidade',
      final_depth_field: 'PROFUNDIDADE_FINAL',
      source_elevation_field: 'Z_RD',
      depth_formula: 'Z_RD - toeElevation + subdrilling',
      default_subdrilling: 0,
      toe_suggestion: { source_field: 'Z Toe', tie_break: 'first_valid_in_document' },
    },
  },
  columns: {
    mvv: ['ID', 'Type', 'Descricao', 'Diameter', 'X Collar', 'Y Collar', 'X Toe', 'Y Toe', 'Z Toe', 'Z Collar', 'Depth', 'Sub Drill', 'Azimuth', 'Dip'],
    rd_only: ['ID', 'Y', 'X', 'Z', 'Profundidade'],
    rd_only_without_depth: ['ID', 'Y', 'X', 'Z'],
  },
  rd_only_export: {
    default_mode: 'with_depth',
    modes: {
      with_depth: { columns_key: 'rd_only', requires_depth_parameters: true },
      without_depth: { columns_key: 'rd_only_without_depth', requires_depth_parameters: false },
    },
  },
};

function test(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
}

test('normalizeHoleKey strips prefixes', () => {
  assert.equal(normalizeHoleKey('L_001', ['E-', 'L-', 'L_']), '1');
  assert.equal(normalizeHoleKey('L-001', ['E-', 'L-', 'L_']), '1');
  assert.equal(normalizeHoleKey('E-157', ['E-', 'L-', 'L_']), '157');
});

test('deduplicateRdRows prefers L survey prefixes over E-', () => {
  const rdRows = [
    { holeKey: '1', TIPO_RD: 'E-', ID_RD: 'E-1', Y_RD: 4, X_RD: 5, Z_RD: 6 },
    { holeKey: '1', TIPO_RD: 'L-', ID_RD: 'L-1', Y_RD: 1, X_RD: 2, Z_RD: 3 },
    { holeKey: '2', TIPO_RD: 'E-', ID_RD: 'E-2', Y_RD: 40, X_RD: 50, Z_RD: 60 },
    { holeKey: '2', TIPO_RD: 'L_', ID_RD: 'L_2', Y_RD: 7, X_RD: 8, Z_RD: 9 },
  ];

  const { treatedRows, selected, dualPrefixCount } = deduplicateRdRows(rdRows, config);
  assert.equal(dualPrefixCount, 2);
  assert.equal(selected.get('1').ID_RD, 'L-1');
  assert.equal(selected.get('2').ID_RD, 'L_2');
  assert.deepEqual(treatedRows.map((row) => row.ID_RD), ['L-1', 'L_2']);
});

test('buildRdOnlyRows maps treated RD rows to configured output columns', () => {
  const treatedRows = [
    { ID_RD: 'E-1', Y_RD: 11, X_RD: 21, Z_RD: 292, holeKey: '1', sourceLine: 1 },
    { ID_RD: 'L_2', Y_RD: 12, X_RD: 22, Z_RD: 280, holeKey: '2', sourceLine: 2 },
  ];
  const rdOnlyConfig = {
    columns: {
      rd_only: ['ID', 'Y', 'X', 'Z', 'Profundidade'],
      rd_only_without_depth: ['ID', 'Y', 'X', 'Z'],
    },
    rd_only_export: {
      default_mode: 'with_depth',
      modes: {
        with_depth: { columns_key: 'rd_only', requires_depth_parameters: true },
        without_depth: { columns_key: 'rd_only_without_depth', requires_depth_parameters: false },
      },
    },
  };

  const rows = buildRdOnlyRows(treatedRows, rdOnlyConfig, 270, 1.5);
  assert.deepEqual(rows, [
    { ID: 1, Y: 11, X: 21, Z: 292, Profundidade: 23.5 },
    { ID: 2, Y: 12, X: 22, Z: 280, Profundidade: 11.5 },
  ]);
});

test('buildRdOnlyRows without depth keeps L- over E- and exports only coordinates', () => {
  const rdRows = [
    { holeKey: '1', TIPO_RD: 'E-', ID_RD: 'E-1', Y_RD: 40, X_RD: 50, Z_RD: 60, sourceLine: 1 },
    { holeKey: '1', TIPO_RD: 'L-', ID_RD: 'L-1', Y_RD: 10, X_RD: 20, Z_RD: 30, sourceLine: 2 },
    { holeKey: '2', TIPO_RD: 'E-', ID_RD: 'E-2', Y_RD: 70, X_RD: 80, Z_RD: 90, sourceLine: 3 },
  ];
  const { treatedRows } = deduplicateRdRows(rdRows, config);
  const rows = buildRdOnlyRows(treatedRows, config, null, 0, 'without_depth');

  assert.deepEqual(rows, [
    { ID: 1, Y: 10, X: 20, Z: 30 },
    { ID: 2, Y: 70, X: 80, Z: 90 },
  ]);
  assert.equal(Object.hasOwn(rows[0], 'Profundidade'), false);
});

test('buildConsolidatedRows falls back to MVV values', () => {
  const mvvRows = [
    { ID: 1, Geometry: 'LIB1', Type: 'TypeA', Descricao: 'A', Diameter: 4, 'X Collar': 100, 'Y Collar': 200, 'X Toe': 110, 'Y Toe': 210, 'Z Toe': 50, 'Z Collar': 60, Depth: 12, 'Sub Drill': 1, Azimuth: 90, Dip: 15, holeKey: '1' },
    { ID: 2, Geometry: 'LIB2', Type: 'TypeB', Descricao: 'B', Diameter: 5, 'X Collar': 101, 'Y Collar': 201, 'X Toe': 111, 'Y Toe': 211, 'Z Toe': 51, 'Z Collar': 61, Depth: 13, 'Sub Drill': 1.5, Azimuth: 95, Dip: 16, holeKey: '2' },
  ];
  const selected = new Map([
    ['1', { ID_RD: 'L-1', TIPO_RD: 'L-', Y_RD: 201, X_RD: 101, Z_RD: 61, holeKey: '1' }],
  ]);

  const { consolidatedRows, summary } = buildConsolidatedRows(mvvRows, selected, 2, 1, config);
  assert.equal(consolidatedRows[0].ID_FINAL, 'L-1');
  assert.equal(consolidatedRows[1].ID_FINAL, 2);
  assert.equal(consolidatedRows[0].PROFUNDIDADE_FINAL, 11);
  assert.equal(consolidatedRows[0].Geometry, 'LIB1');
  assert.equal(consolidatedRows[1].Geometry, 'LIB2');
  assert.equal(consolidatedRows[1].PROFUNDIDADE_FINAL, 13);
  assert.equal(summary.rdMatchedCount, 1);
  assert.equal(summary.rdMissingCount, 1);
  assert.deepEqual(summary.missingHoles, ['2']);
});

test('buildConsolidatedRows maps unplanned RD-only holes to importable plan IDs and collar coordinates', () => {
  const mvvRows = [
    { ID: 1, Geometry: 'LIB1', Type: 'TypeA', Descricao: 'A', Diameter: 4, 'X Collar': 100, 'Y Collar': 200, 'X Toe': 110, 'Y Toe': 210, 'Z Toe': 50, 'Z Collar': 60, Depth: 12, 'Sub Drill': 1, Azimuth: 90, Dip: 15, holeKey: '1' },
    { ID: 3, Geometry: 'LIB3', Type: 'TypeC', Descricao: 'C', Diameter: 6, 'X Collar': 102, 'Y Collar': 202, 'X Toe': 112, 'Y Toe': 212, 'Z Toe': 52, 'Z Collar': 62, Depth: 14, 'Sub Drill': 1, Azimuth: 100, Dip: 17, holeKey: '3' },
  ];
  const rdRows = [
    { ID_RD: 'E-3', TIPO_RD: 'E-', Y_RD: 203, X_RD: 103, Z_RD: 63, holeKey: '3' },
    { ID_RD: 'E-4', TIPO_RD: 'E-', Y_RD: 204, X_RD: 104, Z_RD: 64, holeKey: '4' },
    { ID_RD: 'E-2', TIPO_RD: 'E-', Y_RD: 202, X_RD: 102, Z_RD: 62, holeKey: '2' },
    { ID_RD: 'E-1', TIPO_RD: 'E-', Y_RD: 201, X_RD: 101, Z_RD: 61, holeKey: '1' },
    { ID_RD: 'L-4', TIPO_RD: 'L-', Y_RD: 14, X_RD: 24, Z_RD: 34, holeKey: '4' },
    { ID_RD: 'L-1', TIPO_RD: 'L-', Y_RD: 11, X_RD: 21, Z_RD: 31, holeKey: '1' },
  ];
  const { selected, dualPrefixCount } = deduplicateRdRows(rdRows, config);
  assert.equal(selected.get('4').ID_RD, 'L-4');

  const { consolidatedRows, summary } = buildConsolidatedRows(mvvRows, selected, rdRows.length, dualPrefixCount, config);

  assert.deepEqual(consolidatedRows.map((row) => row.ID_FINAL), ['L-1', 'E-3', 'E-2', 'L-4']);
  assert.equal(consolidatedRows.length, mvvRows.length + 2);
  assert.equal(consolidatedRows[2].ID, 2);
  assert.equal(consolidatedRows[2].Descricao, 'Added');
  assert.equal(consolidatedRows[2].Geometry, 'LIB3-Apropriado');
  assert.equal(consolidatedRows[2]['X Collar'], 102);
  assert.equal(consolidatedRows[2]['Y Collar'], 202);
  assert.equal(consolidatedRows[2]['Z Collar'], 62);
  assert.equal(consolidatedRows[2].Type, null);
  assert.equal(consolidatedRows[2].ID_RD, 'E-2');
  assert.equal(consolidatedRows[2].Y_FINAL, 202);
  assert.equal(consolidatedRows[2].X_FINAL, 102);
  assert.equal(consolidatedRows[2].Z_COLLAR_FINAL, 62);
  assert.equal(consolidatedRows[2].PROFUNDIDADE_FINAL, null);
  assert.equal(consolidatedRows[3].ID_RD, 'L-4');
  assert.equal(consolidatedRows[3].ID, 4);
  assert.equal(consolidatedRows[3].Descricao, 'Added');
  assert.equal(consolidatedRows[3].Geometry, 'LIB1-Apropriado');
  assert.equal(consolidatedRows[3]['X Collar'], 24);
  assert.equal(consolidatedRows[3]['Y Collar'], 14);
  assert.equal(consolidatedRows[3]['Z Collar'], 34);
  assert.equal(consolidatedRows[3]['Z Toe'], null);
  assert.equal(consolidatedRows[3].Depth, null);
  assert.equal(consolidatedRows.some((row) => row.ID_FINAL === 'E-4'), false);
  assert.equal(consolidatedRows.filter((row) => row.ID_FINAL === 'E-3').length, 1);
  assert.equal(summary.rdOnlyIncludedCount, 2);
  assert.deepEqual(summary.rdOnlyHoles, ['2', '4']);
  assert.deepEqual(summary.unplannedToeSuggestion, { value: 50, frequency: 1, validCount: 2, sourceColumn: 'Z Toe' });

  const withDepth = buildConsolidatedRows(mvvRows, selected, rdRows.length, dualPrefixCount, config, { toeElevation: 20, subdrilling: 1 });
  assert.equal(withDepth.consolidatedRows[2].Depth, 43);
  assert.equal(withDepth.consolidatedRows[2]['Profundidade'], 43);
  assert.equal(withDepth.consolidatedRows[2]['Sub Drill'], 1);
  assert.equal(withDepth.consolidatedRows[2].PROFUNDIDADE_FINAL, 43);
  assert.equal(withDepth.consolidatedRows[2]['Z Toe'], 20);
  assert.equal(withDepth.consolidatedRows[3].Depth, 15);
  assert.deepEqual(withDepth.summary.unplannedDepthOptions, { toeElevation: 20, subdrilling: 1, formula: 'Z_RD - toeElevation + subdrilling' });
});

test('profundidade final uses a dedicated 2-decimal format', () => {
  const workbookConfig = JSON.parse(readFileSync(new URL('../config.json', import.meta.url), 'utf8'));
  assert.equal(getNumericFormatForHeader('PROFUNDIDADE_FINAL', workbookConfig), '0.00');
  assert.equal(getNumericFormatForHeader('Z_RD', workbookConfig), '0.000');
});

const mvvBaseValues = { Type: 'Production', Descricao: 'Planned', Diameter: 4, 'X Collar': 100, 'Y Collar': 200, 'X Toe': 110, 'Y Toe': 210, 'Z Toe': 50, 'Z Collar': 60, Depth: 12, 'Sub Drill': 1, Azimuth: 90, Dip: 15 };

function mvvSourceFixture(records) {
  const headers = projectConfig.columns.mvv;
  return {
    fileName: 'MVV.xlsx',
    headers,
    rows: records.map((record, idx) => ({ sourceRow: idx + 2, blank: false, values: headers.map((header) => record[header] ?? null) })),
  };
}

test('MVV Geometry is required, read as trimmed text and kept in the consolidated columns', () => {
  const raw = mvvSourceFixture([{ ...mvvBaseValues, ID: 9, Geometry: ' LIB009 ' }]);
  const validation = validateMvvSource(raw, projectConfig);
  const rows = buildMvvRows(raw, projectConfig, validation);
  assert.equal(rows[0].Geometry, 'LIB009');
  assert.equal(projectConfig.columns.consolidated[1], 'Geometry');
});

test('MVV without the Geometry column, or with a blank Geometry on a planned row, fails explicitly', () => {
  const headersWithoutGeometry = projectConfig.columns.mvv.filter((header) => header !== 'Geometry');
  assert.throws(() => validateMvvSource({ fileName: 'MVV.xlsx', headers: headersWithoutGeometry, rows: [] }, projectConfig), /Geometry/);
  const blankGeometry = mvvSourceFixture([{ ...mvvBaseValues, ID: 9, Geometry: '' }]);
  assert.throws(() => validateMvvSource(blankGeometry, projectConfig), /missing required field Geometry/);
});

test('added holes take the geometry of the nearest planned collar with the configured suffix', () => {
  const mvvRows = [
    { ...mvvBaseValues, ID: 1, Geometry: 'LIB1', holeKey: '1', 'X Collar': 100, 'Y Collar': 200 },
    { ...mvvBaseValues, ID: 3, Geometry: 'LIB61', holeKey: '3', 'X Collar': 500, 'Y Collar': 600 },
  ];
  const selected = new Map([
    ['2', { ID_RD: 'E-2', TIPO_RD: 'E-', Y_RD: 602, X_RD: 498, Z_RD: 62, holeKey: '2', sourceLine: 7 }],
    ['4', { ID_RD: 'L-4', TIPO_RD: 'L-', Y_RD: 201, X_RD: 99, Z_RD: 61, holeKey: '4', sourceLine: 9 }],
  ]);
  const { consolidatedRows, summary } = buildConsolidatedRows(mvvRows, selected, 2, 0, config);
  const added = consolidatedRows.slice(mvvRows.length);
  assert.deepEqual(added.map((row) => row.ID), [2, 4]);
  assert.deepEqual(added.map((row) => row.Geometry), ['LIB61-Apropriado', 'LIB1-Apropriado']);
  assert.deepEqual(summary.unplannedGeometry, [
    { id: 2, sourceId: 'E-2', nearestId: 3, nearestGeometry: 'LIB61', distance: 2.828, geometry: 'LIB61-Apropriado' },
    { id: 4, sourceId: 'L-4', nearestId: 1, nearestGeometry: 'LIB1', distance: 1.414, geometry: 'LIB1-Apropriado' },
  ]);
});

test('added hole geometry keeps the first planned row in MVV order when two collars are equally near', () => {
  const mvvRows = [
    { ...mvvBaseValues, ID: 1, Geometry: 'LIB1', holeKey: '1', 'X Collar': 100, 'Y Collar': 200 },
    { ...mvvBaseValues, ID: 2, Geometry: 'LIB2', holeKey: '2', 'X Collar': 110, 'Y Collar': 210 },
  ];
  const selected = new Map([
    ['9', { ID_RD: 'E-9', TIPO_RD: 'E-', Y_RD: 205, X_RD: 105, Z_RD: 61, holeKey: '9', sourceLine: 3 }],
  ]);
  const { consolidatedRows } = buildConsolidatedRows(mvvRows, selected, 1, 0, config);
  assert.equal(consolidatedRows[2].Geometry, 'LIB1-Apropriado');
});

test('added hole fails explicitly when its nearest planned hole has no Geometry', () => {
  const mvvRows = [{ ...mvvBaseValues, ID: 1, Geometry: '', holeKey: '1', 'X Collar': 100, 'Y Collar': 200 }];
  const selected = new Map([
    ['5', { ID_RD: 'E-5', TIPO_RD: 'E-', Y_RD: 201, X_RD: 101, Z_RD: 61, holeKey: '5', sourceLine: 4 }],
  ]);
  assert.throws(() => buildConsolidatedRows(mvvRows, selected, 1, 0, config), /furo planejado 1 mais próximo não tem Geometry/);
});

test('Geometry is part of the MVV contract, the consolidated columns, the added-hole rule and the log labels', () => {
  assert.ok(projectConfig.columns.mvv.includes('Geometry'));
  assert.ok(projectConfig.validation.mvv_required_row_columns.includes('Geometry'));
  assert.equal(projectConfig.matching.unplanned_import.geometry_field, 'Geometry');
  assert.equal(projectConfig.matching.unplanned_import.geometry_suffix, '-Apropriado');
  assert.ok(projectConfig.output.labels.unplanned_geometry_title);
  assert.ok(projectConfig.output.labels.unplanned_geometry_applied);
});

test('config exposes localized ui packs', () => {
  assert.equal(projectConfig.app.title, 'Consolidação Plan./Exec. | US Vale Verde');
  assert.equal(projectConfig.matching.unplanned_import.id_field, 'ID');
  assert.equal(projectConfig.matching.unplanned_import.description_value, 'Added');
  assert.equal(projectConfig.matching.unplanned_import.x_collar_field, 'X Collar');
  assert.equal(projectConfig.matching.unplanned_import.y_collar_field, 'Y Collar');
  assert.equal(projectConfig.matching.unplanned_import.z_collar_field, 'Z Collar');
  assert.equal(projectConfig.matching.unplanned_import.secondary_depth_field, 'Profundidade');
  assert.equal(projectConfig.ui.default_language, 'pt');
  assert.deepEqual(Object.keys(projectConfig.ui.languages), ['pt', 'en', 'zh']);
  assert.equal(projectConfig.matching.unplanned_import.default_subdrilling, 0);
  assert.equal(projectConfig.ui.languages.pt.language_label, 'Idioma');
  assert.equal(projectConfig.ui.languages.pt.hubbar_title, 'Consolidação Plan./Exec.');
  assert.equal(projectConfig.ui.languages.en.primary_action, 'Consolidate MVV + RD');
  assert.equal(projectConfig.ui.languages.zh.primary_action, '整合 MVV + RD');
  assert.equal(projectConfig.ui.languages.pt.app_subtitle, '');
  assert.deepEqual(projectConfig.ui.languages.pt.workflow_steps.slice(0, 2), ['Anexar Planejado', 'Anexar Realizado']);
  assert.equal(projectConfig.ui.languages.pt.mvv_file_label, 'PLANEJADO.xlsx');
  assert.equal(projectConfig.ui.languages.pt.rd_file_label, 'REALIZADO.txt');
  assert.equal(projectConfig.ui.languages.pt.mvv_file_hint, 'Plano de perfuração');
  assert.equal(projectConfig.ui.languages.pt.rd_file_hint, 'Coordenadas de topografia');
  assert.equal(projectConfig.ui.languages.pt.status_idle, 'Anexe o planejado para começar.');
  assert.equal(projectConfig.ui.languages.pt.files_title, 'Arquivos de entrada');
  assert.equal(projectConfig.ui.languages.pt.files_kicker, 'Entrada');
  assert.equal(projectConfig.ui.languages.pt.summary_title, 'Resumo');
  assert.equal(projectConfig.ui.languages.pt.details_title, 'Log técnico');
  assert.equal(projectConfig.ui.languages.pt.pitdev_open, 'Abrir');
  assert.equal(projectConfig.ui.languages.pt.pitdev_close, 'Fechar');
  assert.equal(projectConfig.ui.languages.pt.summary_kicker, 'Saída');
  assert.equal(projectConfig.ui.languages.pt.secondary_actions_label, 'Outras saídas');
  assert.equal(projectConfig.ui.languages.pt.primary_action, 'Consolidar MVV + RD');
  assert.equal(projectConfig.ui.languages.pt.mvv_only_action, 'Organizar planejado');
  assert.equal(projectConfig.ui.languages.pt.rd_only_action, 'Organizar executado');
  assert.equal(projectConfig.ui.languages.pt.executed_export_mode_label, 'Formato de exportação');
  assert.equal(projectConfig.ui.languages.pt.executed_export_without_depth, 'Sem profundidade (somente colunas)');
  assert.equal(projectConfig.ui.languages.pt.status_ready_mvv, 'Pronto para organizar o planejado.');
  assert.equal(projectConfig.ui.languages.pt.status_ready_rd, 'Pronto para organizar o executado.');
  assert.equal(projectConfig.ui.languages.pt.status_rd_done, 'Executado organizado.');
  assert.equal(projectConfig.ui.languages.pt.errors.unsupported_workbook_profile.includes('nenhum XLSX'), true);
  assert.equal(projectConfig.input.workbook_profiles.unsupported[0].key, 'reg43');
  assert.deepEqual(projectConfig.input.workbook_profiles.unsupported[0].required_sheet_names, ['PROJETO PERFURAÇÃO', 'LEV R&D', 'MEDIÇÃO']);
  assert.equal(projectConfig.ui.languages.pt.toe_elevation_label, 'Cota do pé (m)');
  assert.equal(projectConfig.ui.languages.pt.subdrilling_question, 'Terá subfuração?');
  assert.equal(projectConfig.ui.languages.pt.metrics.toe_elevation, 'Cota do pé');
  assert.equal(projectConfig.ui.languages.pt.metrics.rd_only_included_count, 'RD sem plano');
  assert.equal(projectConfig.ui.languages.pt.metrics.subdrilling, 'Subfuração');
  assert.equal(projectConfig.output.labels.rd_only_included_count, 'Quantidade de furos sem referência planejada incluídos');
  assert.equal(projectConfig.ui.languages.en.toe_elevation_label, 'Toe elevation (m)');
  assert.equal(projectConfig.ui.languages.en.metrics.toe_elevation, 'Toe elevation');
  assert.equal(projectConfig.ui.languages.en.metrics.subdrilling, 'Subdrilling');
  assert.equal(projectConfig.ui.languages.zh.toe_elevation_label, '孔底标高（米）');
  assert.deepEqual(projectConfig.columns.rd_only, ['ID', 'Y', 'X', 'Z', 'Profundidade']);
  assert.deepEqual(projectConfig.columns.rd_only_without_depth, ['ID', 'Y', 'X', 'Z']);
  assert.equal(projectConfig.rd_only_export.default_mode, 'with_depth');
  assert.equal(projectConfig.rd_only_export.modes.with_depth.requires_depth_parameters, true);
  assert.equal(projectConfig.rd_only_export.modes.without_depth.requires_depth_parameters, false);
  assert.equal(projectConfig.output.rd_only_file_name, 'RD_EXECUTADO_ORGANIZADO.xlsx');
  assert.equal(projectConfig.output.sheets.executed, 'RD_EXECUTADO');
  assert.equal(projectConfig.output.pitdev_file_name, 'CONSOLIDACAO_PROJETO_O-PITDEV.xlsx');
  assert.deepEqual(projectConfig.columns.pitdev_consolidated, ['ID', 'Y', 'X', 'Z', 'Diâmetro', 'Azimute', 'Ângulo planejado', 'Ângulo do talude', 'Profundidade']);
  assert.equal(projectConfig.ui.languages.pt.pitdev_field_label, 'Levantamento de campo');
  assert.equal(projectConfig.ui.languages.pt.pitdev_title, 'Consolidação O-PitDev');
  assert.equal(projectConfig.ui.languages.pt.pitdev_action, 'Consolidar O-PitDev');
  assert.equal(projectConfig.ui.languages.pt.pitdev_field_only_action, 'Organizar somente o levantado');
  assert.equal(projectConfig.ui.languages.pt.pitdev_field_only_status_ready, 'Pronto para organizar somente o levantado.');
  assert.equal(projectConfig.ui.languages.pt.pitdev_metrics.field_only_columns_count, 'Colunas');
  assert.deepEqual(projectConfig.pitdev.plan_columns.z_toe, ['Z Toe']);
  assert.deepEqual(projectConfig.pitdev.toe_suggestion, { source_field: 'z_toe', tie_break: 'first_valid_in_document' });
  assert.match(projectConfig.ui.languages.pt.pitdev_toe_suggestion, /\{value\}/);
  assert.equal(projectConfig.output.pitdev_field_only_file_name, 'LEVANTAMENTO_O-PITDEV_ORGANIZADO.xlsx');
  assert.deepEqual(projectConfig.columns.pitdev_field_only, ['ID', 'Y', 'X', 'Z']);
  assert.equal(projectConfig.output.sheets.pitdev_field_only, 'LEVANTAMENTO_O-PITDEV');
  assert.equal(projectConfig.output.sheets.pitdev_field_only_log, 'LOG_LEVANTAMENTO_O-PITDEV');
  assert.equal(projectConfig.output.labels.pitdev_field_only_source_label, 'Levantamento');
  assert.equal(projectConfig.ui.languages.pt.secondary_actions_title, 'Outras saídas');
  assert.equal(Object.hasOwn(projectConfig.ui.languages.pt, 'system_badge'), false);
});

test('rejects a recognized REG43 workbook before generating an incomplete MVV plan', () => {
  const rawMvv = {
    fileName: 'REG43.xlsx',
    sheetName: 'PROJETO PERFURAÇÃO',
    sheetNames: ['PROJETO PERFURAÇÃO', 'LEV R&D', 'MEDIÇÃO'],
    headers: ['ID', 'Diametro', 'X Toe', 'Y Toe', 'Z Toe'],
    rows: [],
  };

  const profile = detectMvvWorkbookProfile(rawMvv, projectConfig);
  assert.equal(profile?.key, 'reg43');
  assert.throws(
    () => validateMvvPlanSource(rawMvv, projectConfig),
    (error) => {
      assert.equal(error.code, 'unsupported_workbook_profile');
      assert.equal(error.details.fileName, 'REG43.xlsx');
      assert.equal(error.details.profileLabel, 'REG43');
      assert.ok(error.details.missingColumns.includes('Depth'));
      return true;
    },
  );
});

test('mvv plan extraction keeps only configured output columns', () => {
  const rawMvv = {
    rows: [
      { blank: false, values: ['F1', 'P', 'ANFO', 6.5, 100, 200, 300, 12, 0.7, 45, -70, 2.1, 35, 'remove'] },
    ],
  };
  const planConfig = {
    columns: {
      mvv_plan: ['ID', 'Type', 'Explosivo', 'Diameter', 'X Collar', 'Y Collar', 'Z Collar', 'Depth', 'Sub Drill', 'Azimuth', 'Dip', 'Tampao', 'Carga'],
    },
    validation: {
      mvv_plan_numeric_fields: ['Diameter', 'X Collar', 'Y Collar', 'Z Collar', 'Depth', 'Sub Drill', 'Azimuth', 'Dip', 'Tampao', 'Carga'],
    },
  };
  const validation = {
    indexMap: new Map(planConfig.columns.mvv_plan.concat('Extra').map((header, index) => [header, index])),
  };

  const rows = buildMvvPlanRows(rawMvv, planConfig, validation);
  assert.deepEqual(Object.keys(rows[0]), planConfig.columns.mvv_plan);
  assert.equal(rows[0].Explosivo, 'ANFO');
  assert.equal(rows[0].Carga, 35);
  assert.equal(Object.hasOwn(rows[0], 'Extra'), false);
});

test('Dip blank and dash are normalized to zero in MVV plan extraction', () => {
  const planConfig = {
    columns: {
      mvv_plan: ['ID', 'Type', 'Explosivo', 'Diameter', 'X Collar', 'Y Collar', 'Z Collar', 'Depth', 'Sub Drill', 'Azimuth', 'Dip', 'Tampao', 'Carga'],
    },
    validation: {
      mvv_plan_numeric_fields: ['Diameter', 'X Collar', 'Y Collar', 'Z Collar', 'Depth', 'Sub Drill', 'Azimuth', 'Dip', 'Tampao', 'Carga'],
    },
  };
  const validation = {
    indexMap: new Map(planConfig.columns.mvv_plan.map((header, index) => [header, index])),
  };
  const rawMvv = {
    rows: [
      { sourceRow: 2, blank: false, values: ['F1', 'P', 'ANFO', 6.5, 100, 200, 300, 12, 0.7, 45, '', 2.1, 35] },
      { sourceRow: 3, blank: false, values: ['F2', 'P', 'ANFO', 6.5, 100, 200, 300, 12, 0.7, 45, '-', 2.1, 35] },
    ],
  };

  const rows = buildMvvPlanRows(rawMvv, planConfig, validation);

  assert.equal(rows[0].Dip, 0);
  assert.equal(rows[1].Dip, 0);
});

test('O-PitDev joins field coordinates and calculates slope angle', () => {
  const pitdevConfig = {
    columns: {
      pitdev_consolidated: ['ID', 'Y', 'X', 'Z', 'Diâmetro', 'Azimute', 'Ângulo planejado', 'Ângulo do talude', 'Profundidade'],
    },
    pitdev: { angle_reference_degrees: 90 },
    input: { pitdev_field_positions: pitdevFieldPositions },
    output: { sheets: { pitdev_consolidated: 'CONSOLIDACAO_O-PITDEV' } },
  };
  const field = {
    rows: [
      { sourceLine: 1, values: ['097', '8929912.804', '748875.907', '293.087', ''] },
      { sourceLine: 2, values: ['133', '8929908.985', '748879.221', '293.088', ''] },
    ],
  };
  const plan = {
    rows: [
      { sourceRow: 4, values: [97, 5, 10, 25, 12] },
      { sourceRow: 5, values: [133, 4, 20, 35, 13] },
      { sourceRow: 6, values: [144, 5, 30, 45, 14] },
    ],
  };
  const validation = { rowCount: 2, seenHoleKeys: new Set(['97', '133']) };
  const planValidation = {
    rowCount: 3,
    columns: { id: 0, diameter: 1, azimuth: 2, angle: 3, depth: 4 },
  };
  const { rows, summary } = buildPitdevRows(field, plan, validation, planValidation, pitdevConfig);
  assert.deepEqual(rows[0], {
    ID: 97,
    Y: 8929912.804,
    X: 748875.907,
    Z: 293.087,
    'Diâmetro': 5,
    Azimute: 10,
    'Ângulo planejado': 25,
    'Ângulo do talude': 65,
    Profundidade: 12,
  });
  assert.equal(rows[1]['Ângulo do talude'], 55);
  assert.equal(summary.matchedCount, 2);
  assert.equal(summary.planWithoutFieldCount, 1);
});

test('O-PitDev treats blank or dash planned angle as zero', () => {
  const pitdevConfig = {
    columns: {
      pitdev_consolidated: ['ID', 'Y', 'X', 'Z', 'Diâmetro', 'Azimute', 'Ângulo planejado', 'Ângulo do talude', 'Profundidade'],
    },
    pitdev: { angle_reference_degrees: 90 },
    input: { pitdev_field_positions: pitdevFieldPositions },
    output: { sheets: { pitdev_consolidated: 'CONSOLIDACAO_O-PITDEV' } },
  };
  const field = { rows: [{ sourceLine: 1, values: ['1', '10', '20', '300'] }, { sourceLine: 2, values: ['2', '11', '21', '301'] }] };
  const plan = { rows: [{ sourceRow: 2, values: [1, 5, 10, '-', 12] }, { sourceRow: 3, values: [2, 5, 10, '', 13] }] };
  const result = buildPitdevRows(field, plan, { rowCount: 2 }, { rowCount: 2, columns: { id: 0, diameter: 1, azimuth: 2, angle: 3, depth: 4 } }, pitdevConfig);

  assert.equal(result.rows[0]['Ângulo planejado'], 0);
  assert.equal(result.rows[0]['Ângulo do talude'], 90);
  assert.equal(result.rows[1]['Ângulo planejado'], 0);
  assert.equal(result.rows[1]['Ângulo do talude'], 90);
});

test('O-PitDev plan validation accepts blank or dash planned angle', () => {
  const validationConfig = {
    pitdev: {
      plan_columns: {
        id: ['ID'],
        diameter: ['Diameter'],
        azimuth: ['Azimuth'],
        angle: ['Dip'],
        depth: ['Depth'],
        z_toe: ['Z Toe'],
      },
      toe_suggestion: {
        source_field: 'z_toe',
        tie_break: 'first_valid_in_document',
      },
    },
  };
  const rawPlan = {
    headers: ['ID', 'Diameter', 'Azimuth', 'Dip', 'Depth', 'Z Toe'],
    rows: [
      { sourceRow: 2, blank: false, values: [1, 5, 10, '', 12, 179.4] },
      { sourceRow: 3, blank: false, values: [2, 5, 10, '-', 13, 179.4] },
    ],
  };

  const validation = validatePitdevPlanSource(rawPlan, validationConfig);

  assert.equal(validation.rowCount, 2);
  assert.deepEqual(validation.columns, { id: 0, diameter: 1, azimuth: 2, angle: 3, depth: 4, z_toe: 5 });
});

test('O-PitDev suggests the most frequent Z Toe and keeps the first value on a tie', () => {
  const suggestionConfig = {
    pitdev: {
      toe_suggestion: {
        source_field: 'z_toe',
        tie_break: 'first_valid_in_document',
      },
    },
  };
  const rawPlan = {
    headers: ['ID', 'Z Toe'],
    rows: [
      { sourceRow: 2, blank: false, values: [1, 180] },
      { sourceRow: 3, blank: false, values: [2, 181] },
      { sourceRow: 4, blank: false, values: [3, 181] },
      { sourceRow: 5, blank: false, values: [4, 180] },
    ],
  };
  const suggestion = suggestPitdevToeElevation(rawPlan, { columns: { z_toe: 1 } }, suggestionConfig);

  assert.deepEqual(suggestion, {
    value: 180,
    frequency: 2,
    validCount: 4,
    distinctValueCount: 2,
    sourceField: 'z_toe',
    sourceColumn: 'Z Toe',
    tieBreak: 'first_valid_in_document',
  });
});

test('O-PitDev requires the configured Z Toe column', () => {
  const validationConfig = {
    pitdev: {
      plan_columns: {
        id: ['ID'],
        diameter: ['Diameter'],
        azimuth: ['Azimuth'],
        angle: ['Dip'],
        depth: ['Depth'],
        z_toe: ['Z Toe'],
      },
      toe_suggestion: {
        source_field: 'z_toe',
        tie_break: 'first_valid_in_document',
      },
    },
  };

  assert.throws(
    () => validatePitdevPlanSource({
      headers: ['ID', 'Diameter', 'Azimuth', 'Dip', 'Depth'],
      rows: [{ sourceRow: 2, blank: false, values: [1, 5, 10, 25, 12] }],
    }, validationConfig),
    /missing required column Z Toe/,
  );
});

test('O-PitDev still rejects non-numeric planned angle text', () => {
  const pitdevConfig = {
    columns: {
      pitdev_consolidated: ['ID', 'Y', 'X', 'Z', 'Diâmetro', 'Azimute', 'Ângulo planejado', 'Ângulo do talude', 'Profundidade'],
    },
    pitdev: { angle_reference_degrees: 90 },
    input: { pitdev_field_positions: pitdevFieldPositions },
    output: { sheets: { pitdev_consolidated: 'CONSOLIDACAO_O-PITDEV' } },
  };
  const field = { rows: [{ sourceLine: 1, values: ['1', '10', '20', '300'] }] };
  const plan = { rows: [{ sourceRow: 2, values: [1, 5, 10, 'abc', 12] }] };

  assert.throws(
    () => buildPitdevRows(field, plan, { rowCount: 1 }, { rowCount: 1, columns: { id: 0, diameter: 1, azimuth: 2, angle: 3, depth: 4 } }, pitdevConfig),
    /invalid numeric value for angle: abc/,
  );
});

test('O-PitDev calculates auxiliary holes only with custom toe and subdrilling', () => {
  const pitdevConfig = { columns: { pitdev_consolidated: ['ID', 'Y', 'X', 'Z', 'Diâmetro', 'Azimute', 'Ângulo planejado', 'Ângulo do talude', 'Profundidade'] }, pitdev: { angle_reference_degrees: 90 }, input: { pitdev_field_positions: pitdevFieldPositions }, output: { sheets: { pitdev_consolidated: 'CONSOLIDACAO_O-PITDEV' } } };
  const field = { rows: [{ sourceLine: 1, values: ['1', '10', '20', '300'] }, { sourceLine: 2, values: ['AUX-9', '11', '21', '298.5'] }] };
  const plan = { rows: [{ sourceRow: 2, values: [1, 5, 10, 25, 12] }] };
  const result = buildPitdevRows(field, plan, { rowCount: 2 }, { rowCount: 1, columns: { id: 0, diameter: 1, azimuth: 2, angle: 3, depth: 4 } }, pitdevConfig, { toeElevation: 290, subdrilling: 1 });
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].Profundidade, 12);
  assert.equal(result.rows[1].Profundidade, 9.5);
  assert.equal(result.rows[1].Diâmetro, null);
  assert.equal(result.summary.auxiliaryCount, 1);
});

test('O-PitDev organizes the field survey without a plan and preserves order', () => {
  const field = {
    rows: [
      { sourceLine: 1, values: ['717', '8930336.609', '748680.663', '187.726', ''] },
      { sourceLine: 2, values: ['716', '8930335.100', '748680.497', '187.891', ''] },
    ],
  };
  const config = {
    input: { pitdev_field_positions: pitdevFieldPositions },
    columns: { pitdev_field_only: ['ID', 'Y', 'X', 'Z'] },
    output: { sheets: { pitdev_field_only: 'LEVANTAMENTO_O-PITDEV' } },
  };

  const result = buildPitdevFieldOnlyRows(field, { rowCount: 2 }, config);

  assert.deepEqual(result.rows, [
    { ID: 717, Y: 8930336.609, X: 748680.663, Z: 187.726 },
    { ID: 716, Y: 8930335.1, X: 748680.497, Z: 187.891 },
  ]);
  assert.equal(result.summary.mode, 'pitdev_field_only');
  assert.equal(result.summary.fieldOnlyCount, 2);
  assert.deepEqual(result.summary.outputColumns, ['ID', 'Y', 'X', 'Z']);
});

test('O-PitDev field-only options: blank toe elevation means ID, Y, X and Z only and blank subdrilling defaults to zero', () => {
  const fieldOnlyConfig = { pitdev: { field_only: { default_subdrilling: 0 } } };
  assert.deepEqual(validatePitdevFieldOnlyOptions({ toeElevation: '', subdrilling: '' }, fieldOnlyConfig), { toeElevation: null, subdrilling: null, diameter: null });
  assert.deepEqual(validatePitdevFieldOnlyOptions({ toeElevation: '  ', subdrilling: '2' }, fieldOnlyConfig), { toeElevation: null, subdrilling: null, diameter: null });
  assert.deepEqual(validatePitdevFieldOnlyOptions({ toeElevation: '285,5', subdrilling: '' }, fieldOnlyConfig), { toeElevation: 285.5, subdrilling: 0, diameter: null });
  assert.deepEqual(validatePitdevFieldOnlyOptions({ toeElevation: 290, subdrilling: '1.5' }, fieldOnlyConfig), { toeElevation: 290, subdrilling: 1.5, diameter: null });
  assert.throws(() => validatePitdevFieldOnlyOptions({ toeElevation: '0', subdrilling: '' }, fieldOnlyConfig), /Cota do pé/);
  assert.throws(() => validatePitdevFieldOnlyOptions({ toeElevation: '12m', subdrilling: '' }, fieldOnlyConfig), /Cota do pé/);
  assert.throws(() => validatePitdevFieldOnlyOptions({ toeElevation: '290', subdrilling: '-1' }, fieldOnlyConfig), /Subfuração/);
  assert.throws(() => validatePitdevFieldOnlyOptions({ toeElevation: '290', subdrilling: 'x' }, fieldOnlyConfig), /Subfuração/);
});

test('O-PitDev field-only options and depth columns are configured for every UI language', () => {
  assert.deepEqual(projectConfig.columns.pitdev_field_only, ['ID', 'Y', 'X', 'Z']);
  assert.equal(projectConfig.pitdev.field_only.default_subdrilling, 0);
  assert.equal(projectConfig.pitdev.field_only.toe_column, 'z_toe');
  assert.equal(projectConfig.pitdev.field_only.subdrilling_column, 'subfuracao');
  assert.equal(projectConfig.pitdev.field_only.depth_column, 'profundidade');
  for (const language of Object.values(projectConfig.ui.languages)) {
    for (const key of ['pitdev_field_only_options_kicker', 'pitdev_field_only_options_title', 'pitdev_field_only_options_hint', 'pitdev_field_only_toe_label', 'pitdev_field_only_subdrilling_label', 'pitdev_field_only_formula', 'pitdev_field_only_submit', 'pitdev_field_only_options_invalid']) {
      assert.equal(typeof language[key], 'string', key);
      assert.notEqual(language[key].trim(), '', key);
    }
    assert.equal(typeof language.pitdev_metrics.field_only_toe, 'string');
    assert.equal(typeof language.pitdev_metrics.field_only_subdrilling, 'string');
    assert.equal(typeof language.pitdev_metrics.field_only_depth, 'string');
  }
  assert.equal(projectConfig.ui.languages.pt.pitdev_field_only_submit, 'Organizar levantado');
});

test('O-PitDev field survey without toe elevation keeps only ID, Y, X and Z', () => {
  const field = {
    rows: [
      { sourceLine: 1, values: ['717', '8930336.609', '748680.663', '187.726', ''] },
    ],
  };
  const config = {
    input: { pitdev_field_positions: pitdevFieldPositions },
    columns: { pitdev_field_only: ['ID', 'Y', 'X', 'Z'], pitdev_field_only_depth: ['ID', 'Y', 'X', 'Z', 'z_toe', 'subfuracao', 'profundidade'] },
    pitdev: { field_only: { default_subdrilling: 0, toe_column: 'z_toe', subdrilling_column: 'subfuracao', depth_column: 'profundidade' } },
    output: { sheets: { pitdev_field_only: 'LEVANTAMENTO_O-PITDEV' } },
  };

  const result = buildPitdevFieldOnlyRows(field, { rowCount: 1 }, config, { toeElevation: null, subdrilling: null, diameter: null });

  assert.deepEqual(result.rows, [{ ID: 717, Y: 8930336.609, X: 748680.663, Z: 187.726 }]);
  assert.deepEqual(result.summary.outputColumns, ['ID', 'Y', 'X', 'Z']);
  assert.equal(result.summary.depthIncluded, false);
});

test('O-PitDev field survey with toe elevation adds z_toe, subfuracao and calculated profundidade', () => {
  const field = {
    rows: [
      { sourceLine: 1, values: ['717', '8930336.609', '748680.663', '187.726', ''] },
      { sourceLine: 2, values: ['716', '8930335.100', '748680.497', '187.891', ''] },
    ],
  };
  const config = {
    input: { pitdev_field_positions: pitdevFieldPositions },
    columns: { pitdev_field_only: ['ID', 'Y', 'X', 'Z'], pitdev_field_only_depth: ['ID', 'Y', 'X', 'Z', 'z_toe', 'subfuracao', 'profundidade'] },
    pitdev: { field_only: { default_subdrilling: 0, toe_column: 'z_toe', subdrilling_column: 'subfuracao', depth_column: 'profundidade' } },
    output: { sheets: { pitdev_field_only: 'LEVANTAMENTO_O-PITDEV' } },
  };

  const result = buildPitdevFieldOnlyRows(field, { rowCount: 2 }, config, { toeElevation: 180, subdrilling: 1.5 });

  assert.deepEqual(result.rows, [
    { ID: 717, Y: 8930336.609, X: 748680.663, Z: 187.726, z_toe: 180, subfuracao: 1.5, profundidade: 9.226 },
    { ID: 716, Y: 8930335.1, X: 748680.497, Z: 187.891, z_toe: 180, subfuracao: 1.5, profundidade: 9.391 },
  ]);
  assert.deepEqual(result.summary.outputColumns, ['ID', 'Y', 'X', 'Z', 'z_toe', 'subfuracao', 'profundidade']);
  assert.equal(result.summary.depthIncluded, true);
  assert.equal(result.summary.toeElevation, 180);
  assert.equal(result.summary.subdrilling, 1.5);
});

test('O-PitDev field survey rejects a calculated depth that is not greater than zero', () => {
  const field = {
    rows: [
      { sourceLine: 1, values: ['717', '8930336.609', '748680.663', '187.726', ''] },
    ],
  };
  const config = {
    input: { pitdev_field_positions: pitdevFieldPositions },
    columns: { pitdev_field_only: ['ID', 'Y', 'X', 'Z'], pitdev_field_only_depth: ['ID', 'Y', 'X', 'Z', 'z_toe', 'subfuracao', 'profundidade'] },
    pitdev: { field_only: { default_subdrilling: 0, toe_column: 'z_toe', subdrilling_column: 'subfuracao', depth_column: 'profundidade' } },
    output: { sheets: { pitdev_field_only: 'LEVANTAMENTO_O-PITDEV' } },
  };

  assert.throws(
    () => buildPitdevFieldOnlyRows(field, { rowCount: 1 }, config, { toeElevation: 190, subdrilling: 0 }),
    /profundidade calculada deve ser maior que zero/,
  );
});

test('O-PitDev suggests the most frequent Sub Drill, skips blanks and keeps the first value on a tie', () => {
  const suggestionConfig = {
    pitdev: {
      subdrill_suggestion: {
        source_field: 'subdrill',
        tie_break: 'first_valid_in_document',
      },
    },
  };
  const rawPlan = {
    headers: ['ID', 'Sub Drill'],
    rows: [
      { sourceRow: 2, blank: false, values: [1, 1] },
      { sourceRow: 3, blank: false, values: [2, ''] },
      { sourceRow: 4, blank: false, values: [3, 2] },
      { sourceRow: 5, blank: false, values: [4, 1] },
      { sourceRow: 6, blank: false, values: [5, 2] },
    ],
  };

  const suggestion = suggestPitdevSubdrilling(rawPlan, { subdrillColumn: 1 }, suggestionConfig);

  assert.deepEqual(suggestion, {
    value: 1,
    frequency: 2,
    validCount: 4,
    distinctValueCount: 2,
    sourceField: 'subdrill',
    sourceColumn: 'Sub Drill',
    tieBreak: 'first_valid_in_document',
  });
});

test('O-PitDev Sub Drill suggestion is absent when the plan has no such column or no filled values', () => {
  const suggestionConfig = { pitdev: { subdrill_suggestion: { source_field: 'subdrill', tie_break: 'first_valid_in_document' } } };
  const rawPlan = {
    headers: ['ID', 'Sub Drill'],
    rows: [
      { sourceRow: 2, blank: false, values: [1, ''] },
    ],
  };

  assert.equal(suggestPitdevSubdrilling(rawPlan, { subdrillColumn: null }, suggestionConfig), null);
  assert.equal(suggestPitdevSubdrilling(rawPlan, { subdrillColumn: 1 }, suggestionConfig), null);
});

test('O-PitDev plan validation reads Sub Drill as optional and rejects negative subdrilling', () => {
  const headers = ['ID', 'Diameter', 'Azimuth', 'Dip', 'Depth', 'Z Toe', 'Sub Drill'];
  const rawPlan = (subdrill) => ({
    headers,
    rows: [{ sourceRow: 2, blank: false, values: [717, 115, 90, 15, 12, 290, subdrill] }],
  });

  assert.equal(validatePitdevPlanSource(rawPlan(1), projectConfig).subdrillColumn, 6);
  assert.throws(() => validatePitdevPlanSource(rawPlan(-1), projectConfig), /não pode ser negativa/);

  const withoutSubdrill = { ...rawPlan(1), headers: headers.slice(0, 6) };
  withoutSubdrill.rows = [{ sourceRow: 2, blank: false, values: [717, 115, 90, 15, 12, 290] }];
  assert.equal(validatePitdevPlanSource(withoutSubdrill, projectConfig).subdrillColumn, null);
});

test('O-PitDev plan suggestion is configured for Sub Drill and every UI language', () => {
  assert.deepEqual(projectConfig.pitdev.plan_columns.subdrill, ['Sub Drill', 'Subdrill', 'Subfuração', 'Subfuracao']);
  assert.equal(projectConfig.pitdev.subdrill_suggestion.source_field, 'subdrill');
  assert.equal(projectConfig.pitdev.subdrill_suggestion.tie_break, 'first_valid_in_document');
  for (const language of Object.values(projectConfig.ui.languages)) {
    for (const key of ['pitdev_field_only_suggestion', 'pitdev_field_only_suggestion_toe', 'pitdev_field_only_suggestion_sub', 'pitdev_field_only_suggestion_sub_missing', 'pitdev_field_only_suggestion_unavailable']) {
      assert.equal(typeof language[key], 'string', key);
      assert.notEqual(language[key].trim(), '', key);
    }
  }
  assert.match(projectConfig.ui.languages.pt.pitdev_field_only_suggestion, /\{parts\}/);
});

test('O-PitDev suggests the most frequent Diameter of the plan and keeps the first value on a tie', () => {
  const suggestionConfig = { pitdev: { diameter_suggestion: { source_field: 'diameter', tie_break: 'first_valid_in_document' } } };
  const rawPlan = {
    headers: ['ID', 'Diameter'],
    rows: [
      { sourceRow: 2, blank: false, values: [1, 115] },
      { sourceRow: 3, blank: false, values: [2, 110] },
      { sourceRow: 4, blank: false, values: [3, 110] },
      { sourceRow: 5, blank: false, values: [4, 115] },
      { sourceRow: 6, blank: false, values: [5, 89] },
    ],
  };

  const suggestion = suggestPitdevDiameter(rawPlan, { columns: { diameter: 1 } }, suggestionConfig);

  assert.deepEqual(suggestion, {
    value: 115,
    frequency: 2,
    validCount: 5,
    distinctValueCount: 3,
    sourceField: 'diameter',
    sourceColumn: 'Diameter',
    tieBreak: 'first_valid_in_document',
  });
});

test('O-PitDev validates the field-only diameter option and keeps it optional', () => {
  const fieldOnlyConfig = { pitdev: { field_only: { default_subdrilling: 0 } } };
  assert.deepEqual(validatePitdevFieldOnlyOptions({ toeElevation: '', subdrilling: '', diameter: '' }, fieldOnlyConfig), { toeElevation: null, subdrilling: null, diameter: null });
  assert.deepEqual(validatePitdevFieldOnlyOptions({ toeElevation: '', subdrilling: '', diameter: '115,5' }, fieldOnlyConfig), { toeElevation: null, subdrilling: null, diameter: 115.5 });
  assert.throws(() => validatePitdevFieldOnlyOptions({ toeElevation: '', subdrilling: '', diameter: '0' }, fieldOnlyConfig), /Diâmetro/);
  assert.throws(() => validatePitdevFieldOnlyOptions({ toeElevation: '', subdrilling: '', diameter: 'abc' }, fieldOnlyConfig), /Diâmetro/);
});

test('O-PitDev field survey adds diametro after XYZ, with or without toe elevation', () => {
  const field = {
    rows: [
      { sourceLine: 1, values: ['717', '8930336.609', '748680.663', '317.726', ''] },
    ],
  };
  const config = {
    input: { pitdev_field_positions: pitdevFieldPositions },
    columns: { pitdev_field_only: ['ID', 'Y', 'X', 'Z'] },
    pitdev: { field_only: { default_subdrilling: 0, toe_column: 'z_toe', subdrilling_column: 'subfuracao', depth_column: 'profundidade', diameter_column: 'diametro' } },
    output: { sheets: { pitdev_field_only: 'LEVANTAMENTO_O-PITDEV' } },
  };

  const onlyDiameter = buildPitdevFieldOnlyRows(field, { rowCount: 1 }, config, { toeElevation: null, subdrilling: null, diameter: 115 });
  assert.deepEqual(onlyDiameter.rows, [{ ID: 717, Y: 8930336.609, X: 748680.663, Z: 317.726, diametro: 115 }]);
  assert.deepEqual(onlyDiameter.summary.outputColumns, ['ID', 'Y', 'X', 'Z', 'diametro']);
  assert.equal(onlyDiameter.summary.diameterIncluded, true);

  const both = buildPitdevFieldOnlyRows(field, { rowCount: 1 }, config, { toeElevation: 290, subdrilling: 1, diameter: 115 });
  assert.deepEqual(both.summary.outputColumns, ['ID', 'Y', 'X', 'Z', 'diametro', 'z_toe', 'subfuracao', 'profundidade']);
  assert.deepEqual(both.rows, [{ ID: 717, Y: 8930336.609, X: 748680.663, Z: 317.726, diametro: 115, z_toe: 290, subfuracao: 1, profundidade: 28.726 }]);
});

test('O-PitDev plan suggestion includes Diameter and the diameter column is configured for every UI language', () => {
  assert.equal(projectConfig.pitdev.diameter_suggestion.source_field, 'diameter');
  assert.equal(projectConfig.pitdev.field_only.diameter_column, 'diametro');
  for (const language of Object.values(projectConfig.ui.languages)) {
    assert.equal(typeof language.pitdev_field_only_diameter_label, 'string');
    assert.equal(typeof language.pitdev_field_only_suggestion_diameter, 'string');
    assert.equal(typeof language.pitdev_metrics.field_only_diameter, 'string');
  }
});

test('legacy branding is removed', () => {
  const configText = JSON.stringify(projectConfig);
  const legacyTitle = ['M', 'V', 'V', '/', 'R', 'D', ' ', 'D', 'a', 't', 'a', ' ', 'C', 'o', 'n', 's', 'o', 'l', 'e'].join('');
  const legacyEyebrow = ['E', 'M', 'T', 'S'].join('');
  assert.equal(configText.includes(legacyTitle), false);
  assert.equal(configText.includes(legacyEyebrow), false);
});

test('header band follows the dark Enaex standard with white logo, title and unit', () => {
  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(indexHtml, /class="enaex-band"/);
  assert.match(indexHtml, /src="\.\/assets\/enaex-brasil-white\.png"/);
  assert.match(indexHtml, /alt="Enaex Brasil"/);
  assert.match(indexHtml, /class="enaex-band__unit">US Vale Verde</);
  assert.equal((indexHtml.match(/enaex-brasil(-white)?\.png/g) || []).length, 1);
  assert.match(styles, /\.enaex-band\s*\{[^}]*background: #3a434b/);
  assert.match(styles, /border-bottom: 3px solid #e20613/);
});

test('module screen shows every module visible and keeps downloads hidden until a workbook exists', () => {
  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

  assert.equal((indexHtml.match(/enaex-brasil(-white)?\.png/g) || []).length, 1);
  assert.doesNotMatch(indexHtml, /<details id="secondaryActions"/);
  assert.doesNotMatch(indexHtml, /<details class="panel/);
  assert.equal((indexHtml.match(/<section class="module/g) || []).length, 3);
  assert.match(indexHtml, /<h2 id="mvvModuleTitle" class="module-title">MVV \+ RD<\/h2>/);
  assert.match(indexHtml, /<section class="module pitdev-panel"/);
  assert.match(indexHtml, /<section class="module module--wide plan-merge-panel"/);
  assert.match(indexHtml, /id="mvvOnlyBtn" class="secondary" type="button" disabled/);
  assert.match(indexHtml, /id="rdOnlyBtn" class="secondary" type="button" disabled/);
  assert.match(indexHtml, /id="pitdevFieldOnlyBtn" class="secondary" type="button" disabled/);
  assert.match(indexHtml, /id="downloadLink" class="secondary" hidden/);
  assert.match(indexHtml, /id="pitdevDownloadLink" class="secondary" hidden/);
  assert.match(indexHtml, /id="planMergeDownloadLink" class="secondary" hidden/);
  assert.match(indexHtml, /id="pitdevToeSuggestion" class="pitdev-toe-suggestion" hidden/);
  assert.match(indexHtml, /id="mvvFile" class="visually-hidden-input"/);
  assert.match(indexHtml, /id="statusBox" data-tone="idle" role="status" aria-live="polite"/);
  assert.match(indexHtml, /id="pitdevOptionsError" class="form-error" role="alert" hidden/);
  assert.match(indexHtml, /name="rdExportMode" value="with_depth" checked/);
  assert.match(indexHtml, /name="rdExportMode" value="without_depth"/);
  assert.match(indexHtml, /id="executedDepthFields" class="options-grid"/);
  assert.match(styles, /\[hidden\]\s*\{\s*display:\s*none !important;/);
  assert.match(styles, /\.visually-hidden-input\s*\{/);
  assert.match(styles, /\.sr-only\s*\{/);
  assert.match(styles, /\.summary-panel\[hidden\]\s*\{/);
});

test('explanatory hints stay screen-reader only and the page script finds every element it reads', () => {
  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const appJs = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const hintIds = ['pitdevHint', 'planMergeHint', 'planMergeOrderHint', 'executedOptionsHint', 'unplannedOptionsHint', 'pitdevOptionsHint', 'pitdevFieldOnlyHint', 'depthFormula', 'pitdevFormula', 'unplannedDepthFormula', 'columnsOnlyHint', 'mvvFileHint', 'rdFileHint', 'pitdevFieldFileHint', 'pitdevPlanFileHint', 'planMergeFileHint', 'summaryEmpty', 'matchedExportHint'];
  for (const id of hintIds) {
    const tag = indexHtml.match(new RegExp(`<[a-z0-9]+ [^>]*id="${id}"[^>]*>`));
    assert.ok(tag, `missing element ${id}`);
    assert.match(tag[0], /class="[^"]*\bsr-only\b/, `${id} must be screen-reader only`);
  }
  const scriptIds = new Set([...appJs.matchAll(/qs\('([A-Za-z0-9_-]+)'\)/g)].map((match) => match[1]));
  const htmlIds = new Set([...indexHtml.matchAll(/id="([^"]+)"/g)].map((match) => match[1]));
  assert.deepEqual([...scriptIds].filter((id) => !htmlIds.has(id)), []);
  for (const language of Object.values(projectConfig.ui.languages)) {
    assert.equal(typeof language.module_mvv_title, 'string');
  }
});

test('plan CSV parser supports escaped quotes, quoted delimiters and embedded line breaks', () => {
  const parsed = parsePlanCsvText(
    '\uFEFFNumber, Label, Comment\r\n10, , "rock, \"\"granite\"\" hole"\r\n11, , "first line\r\nsecond line"\r\n',
    projectConfig.plan_merge.input,
  );

  assert.deepEqual(parsed.headers, ['Number', 'Label', 'Comment']);
  assert.deepEqual(parsed.rows.map((row) => row.values), [
    ['10', '', 'rock, "granite" hole'],
    ['11', '', 'first line\r\nsecond line'],
  ]);
});

test('merging plans applies the configured offset only to Number and preserves CSV values and order', () => {
  const plans = [
    { fileName: 'one.csv', headers: ['Number', 'Label', 'Length'], rows: [{ recordNumber: 2, values: ['10', '', '5.200'] }] },
    { fileName: 'two.csv', headers: ['Number', 'Label', 'Length'], rows: [{ recordNumber: 2, values: ['10', 'B', '4.700'] }] },
    { fileName: 'three.csv', headers: ['Number', 'Label', 'Length'], rows: [{ recordNumber: 2, values: ['10', 'C', '0.600'] }] },
  ];
  const validation = validatePlanMergeSources(plans, projectConfig);
  const merged = mergePlanRows(plans, validation, projectConfig);

  assert.deepEqual(merged.headers, plans[0].headers);
  assert.deepEqual(merged.rows, [
    ['10', '', '5.200'],
    ['10010', 'B', '4.700'],
    ['20010', 'C', '0.600'],
  ]);
  assert.deepEqual(merged.summary.plans.map(({ offset, rowCount }) => ({ offset, rowCount })), [
    { offset: 0, rowCount: 1 },
    { offset: 10000, rowCount: 1 },
    { offset: 20000, rowCount: 1 },
  ]);

  const csv = serializePlanCsv(merged.headers, merged.rows, projectConfig.plan_merge.output);
  assert.equal(csv.startsWith('Number, Label, Length\r\n'), true);
  assert.equal(csv.endsWith('\r\n'), true);
  assert.equal(csv.includes('5.200'), true);
  const exported = parsePlanCsvText(csv, projectConfig.plan_merge.input);
  assert.deepEqual(exported.headers, merged.headers);
  assert.deepEqual(exported.rows.map((row) => row.values), merged.rows);
});

test('plan CSV validation rejects incompatible headers, malformed IDs and collisions', () => {
  const validPlan = (fileName, number) => ({
    fileName,
    headers: ['Number', 'Label'],
    rows: [{ recordNumber: 2, values: [String(number), ''] }],
  });

  assert.throws(
    () => validatePlanMergeSources([validPlan('one.csv', 1), { ...validPlan('two.csv', 2), headers: ['Number', 'Other'] }], projectConfig),
    (error) => error.code === 'plan_merge_header_mismatch',
  );
  assert.throws(
    () => validatePlanMergeSources([validPlan('one.csv', '1.2'), validPlan('two.csv', 2)], projectConfig),
    (error) => error.code === 'plan_merge_invalid_number',
  );
  assert.throws(
    () => validatePlanMergeSources([validPlan('one.csv', 10010), validPlan('two.csv', 10)], projectConfig),
    (error) => error.code === 'plan_merge_duplicate_number' && error.details.adjustedNumber === 10010,
  );
});

test('CSV plan merge UI and configuration expose ordered multi-file import and the download contract', () => {
  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const cacheToken = '20261217-rd-ignore-1';

  assert.equal(projectConfig.files.plan_merge.accept, '.csv');
  assert.equal(projectConfig.plan_merge.number_header, 'Number');
  assert.equal(projectConfig.plan_merge.increment, 10000);
  assert.equal(projectConfig.plan_merge.min_plan_count, 2);
  assert.equal(projectConfig.plan_merge.output.separator, ', ');
  assert.equal(projectConfig.plan_merge.output.line_ending, '\r\n');
  assert.equal(projectConfig.plan_merge.output.utf8_bom, false);
  assert.equal(projectConfig.output.plan_merge_file_name, 'PLANOS_DE_FUROS_COMBINADOS.csv');
  assert.equal(projectConfig.ui.languages.pt.plan_merge_title, 'Juntar projetos de desmonte');
  for (const language of Object.values(projectConfig.ui.languages)) {
    assert.equal(typeof language.plan_merge_title, 'string');
    assert.equal(typeof language.plan_merge_order_hint, 'string');
    assert.equal(typeof language.errors.plan_merge_duplicate_number, 'string');
  }
  assert.match(indexHtml, /id="planMergeFiles"[^>]*multiple/);
  assert.match(indexHtml, /id="planMergeTitle" class="module-title">Juntar projetos de desmonte<\/h2>/);
  assert.match(indexHtml, /id="planMergeList"/);
  assert.match(indexHtml, /id="planMergeDownloadLink" class="secondary" hidden/);
  assert.match(indexHtml, new RegExp(cacheToken));
});

// Fixture da exportação filtrada: 7 furos MVV e 1 furo Added (E-8).
// Production: 1 e 3 com RD; Pre-Splitting: 5 com RD e 2 sem RD; Buffer: 6 com RD e 7 sem RD; Other: 4 com RD (tipo fora do filtro).
function matchedFixture() {
  const base = { Geometry: 'LIB-M', Descricao: 'Planned', Diameter: 4, 'X Collar': 100, 'Y Collar': 200, 'X Toe': 110, 'Y Toe': 210, 'Z Toe': 50, 'Z Collar': 60, Depth: 12, 'Sub Drill': 1, Azimuth: 90, Dip: 15 };
  const mvvRows = [
    { ...base, ID: 1, Type: 'Production', holeKey: '1' },
    { ...base, ID: 2, Type: 'Pre-Splitting', holeKey: '2' },
    { ...base, ID: 3, Type: 'Production', holeKey: '3' },
    { ...base, ID: 4, Type: 'Other', holeKey: '4' },
    { ...base, ID: 5, Type: ' pre-splitting ', holeKey: '5' },
    { ...base, ID: 6, Type: 'Buffer', holeKey: '6' },
    { ...base, ID: 7, Type: 'Buffer', holeKey: '7' },
  ];
  const rdRows = [
    { ID_RD: 'L-1', TIPO_RD: 'L-', Y_RD: 11, X_RD: 21, Z_RD: 31, holeKey: '1' },
    { ID_RD: 'E-3', TIPO_RD: 'E-', Y_RD: 13, X_RD: 23, Z_RD: 33, holeKey: '3' },
    { ID_RD: 'L-4', TIPO_RD: 'L-', Y_RD: 14, X_RD: 24, Z_RD: 34, holeKey: '4' },
    { ID_RD: 'L-5', TIPO_RD: 'L-', Y_RD: 15, X_RD: 25, Z_RD: 35, holeKey: '5' },
    { ID_RD: 'L-6', TIPO_RD: 'L-', Y_RD: 16, X_RD: 26, Z_RD: 36, holeKey: '6' },
    { ID_RD: 'E-8', TIPO_RD: 'E-', Y_RD: 18, X_RD: 28, Z_RD: 38, holeKey: '8' },
  ];
  const { selected, dualPrefixCount } = deduplicateRdRows(rdRows, config);
  return buildConsolidatedRows(mvvRows, selected, rdRows.length, dualPrefixCount, config);
}

test('matched export keeps planned holes with Y_RD and the chosen Types, in MVV order, and counts every exclusion', () => {
  const built = matchedFixture();
  assert.deepEqual(built.rowOrigins, ['planned', 'planned', 'planned', 'planned', 'planned', 'planned', 'planned', 'added']);

  const options = resolveMatchedExportOptions(projectConfig, { typeModes: ['production', 'pre_split'], includeAdded: false });
  const { rows, counts } = filterMatchedConsolidatedRows(built, options);
  assert.deepEqual(rows.map((row) => row.ID_FINAL), ['L-1', 'E-3', 'L-5']);
  assert.deepEqual(counts, {
    plannedTotal: 7,
    plannedUnmatched: 2,
    plannedTypeExcluded: 2,
    plannedIncluded: 3,
    addedAvailable: 1,
    addedIncluded: 0,
    exportedCount: 3,
  });
});

test('matched export accepts every combination of Production, Pre-Split and Buffer, with or without Added', () => {
  const built = matchedFixture();
  const combos = [
    [['production'], ['L-1', 'E-3'], 'PRODUCAO'],
    [['pre_split'], ['L-5'], 'PRE-CORTE'],
    [['buffer'], ['L-6'], 'BUFFER'],
    [['production', 'pre_split'], ['L-1', 'E-3', 'L-5'], 'PRODUCAO_PRE-CORTE'],
    [['production', 'buffer'], ['L-1', 'E-3', 'L-6'], 'PRODUCAO_BUFFER'],
    [['pre_split', 'buffer'], ['L-5', 'L-6'], 'PRE-CORTE_BUFFER'],
    [['production', 'pre_split', 'buffer'], ['L-1', 'E-3', 'L-5', 'L-6'], 'PRODUCAO_PRE-CORTE_BUFFER'],
  ];
  for (const [typeModes, expectedIds, suffix] of combos) {
    for (const includeAdded of [false, true]) {
      const label = JSON.stringify({ typeModes, includeAdded });
      const options = resolveMatchedExportOptions(projectConfig, { typeModes, includeAdded });
      const { rows } = filterMatchedConsolidatedRows(built, options);
      assert.deepEqual(rows.map((row) => row.ID_FINAL), includeAdded ? [...expectedIds, 'E-8'] : expectedIds, label);
      assert.equal(options.fileName, `MVV_RD_CONSOLIDADO_Y_RD_${suffix}${includeAdded ? '_ADDED' : ''}.xlsx`, label);
    }
  }
  // A ordem em que o usuário marca os tipos não muda o resultado nem o nome do arquivo.
  const reversed = resolveMatchedExportOptions(projectConfig, { typeModes: ['buffer', 'pre_split', 'production'] });
  assert.deepEqual(reversed.typeModes, ['production', 'pre_split', 'buffer']);
  assert.equal(reversed.fileName, 'MVV_RD_CONSOLIDADO_Y_RD_PRODUCAO_PRE-CORTE_BUFFER.xlsx');
});

test('matched export fails explicitly for empty or unknown type lists, unknown row origins and filters without rows', () => {
  assert.throws(() => resolveMatchedExportOptions(projectConfig, { typeModes: ['unknown'] }), /tipo de furo/);
  assert.throws(
    () => resolveMatchedExportOptions(projectConfig, { typeModes: [] }),
    (error) => error.code === MATCHED_EXPORT_NO_TYPE_CODE,
  );
  assert.throws(() => resolveMatchedExportOptions(projectConfig, { typeModes: ['production'], includeAdded: 'yes' }), /verdadeira ou falsa/);

  const built = matchedFixture();
  const options = resolveMatchedExportOptions(projectConfig, { typeModes: ['production'], includeAdded: false });
  assert.throws(
    () => filterMatchedConsolidatedRows({ consolidatedRows: [built.consolidatedRows[0]], rowOrigins: [] }, options),
    /Origem das linhas/,
  );
  assert.throws(
    () => filterMatchedConsolidatedRows({ consolidatedRows: [built.consolidatedRows[0]], rowOrigins: ['unknown'] }, options),
    /Origem desconhecida/,
  );
  const addedRow = built.consolidatedRows[built.consolidatedRows.length - 1];
  assert.throws(
    () => filterMatchedConsolidatedRows({ consolidatedRows: [addedRow], rowOrigins: ['added'] }, options),
    (error) => error.code === MATCHED_EXPORT_EMPTY_CODE,
  );
});

test('matched export defaults and file names come from config', () => {
  const defaults = resolveMatchedExportOptions(projectConfig);
  assert.deepEqual(defaults.typeModes, ['production', 'pre_split']);
  assert.equal(defaults.includeAdded, false);
  assert.equal(defaults.fileName, 'MVV_RD_CONSOLIDADO_Y_RD_PRODUCAO_PRE-CORTE.xlsx');
});

test('matched export is configured, localized and wired in the page for every UI language', () => {
  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const appJs = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const settings = projectConfig.matched_export;
  assert.equal(settings.match_field, 'Y_RD');
  assert.equal(settings.type_field, 'Type');
  assert.deepEqual(Object.keys(settings.type_options), ['production', 'pre_split', 'buffer']);
  assert.deepEqual(settings.type_options.buffer.types, ['Buffer']);
  assert.deepEqual(settings.default_types, ['production', 'pre_split']);

  for (const id of ['matchedExportOptions', 'matchedExportBtn', 'matchedExportStatus', 'matchedIncludeAdded', 'matchedExportLegend', 'matchedBufferLabel']) {
    assert.match(indexHtml, new RegExp(`id="${id}"`), id);
  }
  for (const value of ['production', 'pre_split', 'buffer']) {
    assert.match(indexHtml, new RegExp(`type="checkbox" name="matchedType" value="${value}"`), value);
  }
  assert.match(indexHtml, /id="matchedExportBtn" class="secondary" type="submit" disabled/);

  const uiKeys = ['matched_export_legend', 'matched_export_production', 'matched_export_pre_split', 'matched_export_buffer', 'matched_export_include_added', 'matched_export_hint', 'matched_export_action', 'matched_status_idle', 'matched_status_working', 'matched_status_error'];
  for (const code of ['pt', 'en', 'zh']) {
    const ui = projectConfig.ui.languages[code];
    for (const key of uiKeys) assert.equal(typeof ui[key], 'string', `${code}.${key}`);
    assert.match(ui.matched_status_done, /\{fileName\}/, code);
    assert.match(ui.matched_status_done, /\{count\}/, code);
    assert.equal(typeof ui.errors.matched_export_empty, 'string', code);
    assert.equal(typeof ui.errors.matched_export_no_type, 'string', code);
  }
  for (const key of ['matched_export_title', 'matched_export_type_mode', 'matched_export_include_added', 'matched_export_planned_total', 'matched_export_unmatched', 'matched_export_type_excluded', 'matched_export_added_available', 'matched_export_rows']) {
    assert.equal(typeof projectConfig.output.labels[key], 'string', key);
  }
  // Regressão: o log do filtro usa rótulos de config; uma chave ausente só aparece no navegador.
  const writerJs = readFileSync(new URL('../src/writer.js', import.meta.url), 'utf8');
  const usedLabels = [...writerJs.matchAll(/labels\.(matched_export_\w+)/g)].map((match) => match[1]);
  assert.ok(usedLabels.length >= 8, 'matched export log section must use config labels');
  for (const key of usedLabels) {
    assert.equal(typeof projectConfig.output.labels[key], 'string', `output.labels.${key}`);
  }
  assert.match(appJs, /matchedExport: selection/);
  assert.match(appJs, /matched\.counts\.addedIncluded > 0 && !state\.unplannedDepthOptions/);
});

async function asyncTest(name, fn) {
  try {
    await fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
}

function rdFile(text) {
  return { name: 'RD.txt', text: async () => text };
}

await asyncTest('RD second field with text is ignored with a non-blocking warning', async () => {
  const raw = await readRdFile(rdFile([
    'L-165,,8930287.300,748930.100,281.100',
    'L-166,d,8930287.328,748938.816,281.240',
    'L-167, Piquete ,8930287.385,748944.278,281.245',
    '',
    'E-168 ; ; 8930287.360 ; 748949.770 ; 281.191 ;',
    'E-169,,8930287.396,748955.283,281.316,',
  ].join('\r\n')), projectConfig);

  const validation = validateRdSource(raw, projectConfig);
  assert.equal(validation.rowCount, 5);
  assert.deepEqual(validation.warnings, [
    { code: 'rd_ignored_second_field', line: 2, value: 'd' },
    { code: 'rd_ignored_second_field', line: 3, value: 'Piquete' },
  ]);

  const rows = buildRdRows(raw, projectConfig);
  assert.equal(rows.length, 5);
  assert.deepEqual(
    rows.map((row) => [row.ID_RD, row.Y_RD, row.X_RD, row.Z_RD]),
    [
      ['L-165', 8930287.3, 748930.1, 281.1],
      ['L-166', 8930287.328, 748938.816, 281.24],
      ['L-167', 8930287.385, 748944.278, 281.245],
      ['E-168', 8930287.36, 748949.77, 281.191],
      ['E-169', 8930287.396, 748955.283, 281.316],
    ],
  );
});

// Linha real da RD 2-PP0771226.txt (linha 929): ID "1000" sem prefixo, com texto "Rape" no segundo campo.
await asyncTest('RD ID listed in matching.rd_ignored_ids is disregarded with a warning and other invalid prefixes still block', async () => {
  assert.deepEqual(projectConfig.matching.rd_ignored_ids, ['1000']);
  const text = [
    'L-165,,8930287.300,748930.100,281.100',
    '1000,Rape,8930460.280,748742.771,185.789',
    'E-168,,8930287.360,748949.770,281.191',
  ].join('\r\n');
  const raw = await readRdFile(rdFile(text), projectConfig);

  const validation = validateRdSource(raw, projectConfig);
  assert.equal(validation.rowCount, 3);
  assert.deepEqual(validation.warnings, [{ code: 'rd_ignored_by_config', line: 2, value: '1000' }]);

  const rows = buildRdRows(raw, projectConfig);
  assert.deepEqual(rows.map((row) => row.ID_RD), ['L-165', 'E-168']);
  const { treatedRows } = deduplicateRdRows(rows, projectConfig);
  assert.deepEqual(treatedRows.map((row) => row.ID_RD), ['L-165', 'E-168']);

  const strictConfig = { ...projectConfig, matching: { ...projectConfig.matching, rd_ignored_ids: [] } };
  assert.throws(() => validateRdSource(raw, strictConfig), /RD line 2: invalid prefix in ID_RD -> 1000/);

  const unlisted = await readRdFile(rdFile('X-172,d,8930287.417,748971.767,280.370'), projectConfig);
  assert.throws(() => validateRdSource(unlisted, projectConfig), /invalid prefix in ID_RD -> X-172/);
});

await asyncTest('RD ignored-by-config warning is configured for every UI language', () => {
  for (const code of ['pt', 'en', 'zh']) {
    const label = projectConfig.ui.languages[code].warnings.rd_ignored_by_config;
    assert.match(label, /\{line\}/, code);
    assert.match(label, /\{value\}/, code);
  }
});

await asyncTest('RD structural errors remain blocking', async () => {
  const cases = [
    ['L-170,d,8930287.336,748960.776', /expected 5 fields, found 4/],
    ['L-171,d,abc,748966.300,280.532', /invalid numeric value for Y_RD: abc/],
    ['X-172,d,8930287.417,748971.767,280.370', /invalid prefix in ID_RD -> X-172/],
    [',d,8930287.417,748971.767,280.370', /missing ID_RD/],
    ['L-173,d,8930287.362,748977.273,', /missing required field Z_RD/],
  ];
  for (const [line, pattern] of cases) {
    const raw = await readRdFile(rdFile(line), projectConfig);
    assert.throws(() => validateRdSource(raw, projectConfig), pattern, line);
  }
});

await asyncTest('RD warning label is configured for every UI language', () => {
  for (const code of ['pt', 'en', 'zh']) {
    const label = projectConfig.ui.languages[code].warnings.rd_ignored_second_field;
    assert.match(label, /\{line\}/);
    assert.match(label, /\{value\}/);
  }
  assert.equal(projectConfig.validation.warning_display_limit, 20);
  assert.deepEqual(projectConfig.input.rd_alternate_delimiters, [';']);
});

// Fixture: linhas reais 292 a 297 do REALIZADO CRISTA_F3.txt (L_74_1 corresponde a linha 296),
// seguidas de uma linha sintetica L_12A (ID alfanumerico fora da MVV) para o caminho de aviso.
await asyncTest('RD repetition suffix L_74_1 is read as hole 74, keeps the first L_74 record and warns instead of failing', async () => {
  const rdText = readFileSync(new URL('./fixtures/rd_repetition_suffix.txt', import.meta.url), 'utf8');
  const raw = await readRdFile(rdFile(rdText), projectConfig);
  validateRdSource(raw, projectConfig);

  const mvvRows = ['73', '74', '75', '76', '77'].map((key) => ({
    ID: Number(key), Type: 'T', Descricao: 'D', Diameter: 4, 'X Collar': 1, 'Y Collar': 2, 'X Toe': 1, 'Y Toe': 2, 'Z Toe': 250,
    'Z Collar': 290, Depth: 20, 'Sub Drill': 1, Azimuth: 90, Dip: 15, holeKey: key,
  }));
  const mvvKeys = new Set(mvvRows.map((row) => row.holeKey));

  const rdRows = buildRdRows(raw, projectConfig, mvvKeys);
  const repeated = rdRows.find((row) => row.ID_RD === 'L_74_1');
  assert.equal(repeated.holeKey, '74');
  assert.equal(repeated.repetitionSuffix, '1');
  assert.equal(repeated.sourceLine, 5);

  const { selected, dualPrefixCount } = deduplicateRdRows(rdRows, projectConfig);
  assert.equal(selected.get('74').ID_RD, 'L_74');
  const { consolidatedRows, summary } = buildConsolidatedRows(mvvRows, selected, rdRows.length, dualPrefixCount, projectConfig);

  assert.equal(consolidatedRows.find((row) => row.ID === 74).ID_FINAL, 'L_74');
  assert.equal(consolidatedRows.length, mvvRows.length);
  assert.deepEqual(summary.rdSkippedRows, [{ line: 7, id: 'L_12A', key: '12A' }]);

  const warnings = [...buildRdIdWarnings(rdRows, selected), ...buildRdSkippedWarnings(summary.rdSkippedRows)];
  assert.deepEqual(warnings, [
    { code: 'rd_id_suffix_ignored', line: 5, value: 'L_74_1', key: '74', keptLine: 4, keptId: 'L_74' },
    { code: 'rd_unplanned_id_skipped', line: 7, value: 'L_12A', key: '12A' },
  ]);
});

await asyncTest('RD suffix is kept literal when the full ID exists in the MVV and RD-only export skips non-numeric IDs', async () => {
  const rdText = readFileSync(new URL('./fixtures/rd_repetition_suffix.txt', import.meta.url), 'utf8');
  const raw = await readRdFile(rdFile(rdText), projectConfig);

  const literal = buildRdRows(raw, projectConfig, new Set(['74_1']));
  assert.equal(literal.find((row) => row.ID_RD === 'L_74_1').holeKey, '74_1');

  const rdRows = buildRdRows(raw, projectConfig);
  const { treatedRows } = deduplicateRdRows(rdRows, projectConfig);
  const { importable, skipped } = partitionImportableHoleRows(treatedRows);
  assert.deepEqual(skipped.map((row) => row.id), ['L_12A']);
  const rows = buildRdOnlyRows(importable, projectConfig, 250, 1, 'with_depth');
  assert.equal(rows.length, importable.length);
  assert.equal(rows.find((row) => row.ID === 74).Y, 8930030.078);
});

await asyncTest('RD repetition and skip warnings are configured for every UI language', () => {
  for (const code of ['pt', 'en', 'zh']) {
    const warnings = projectConfig.ui.languages[code].warnings;
    for (const key of ['rd_id_suffix_normalized', 'rd_id_suffix_ignored', 'rd_unplanned_id_skipped']) {
      assert.match(warnings[key], /\{line\}/, `${code}.${key}`);
      assert.match(warnings[key], /\{value\}/, `${code}.${key}`);
    }
  }
  assert.equal(projectConfig.matching.rd_repetition_suffix_pattern, '^(.+)_(\\d+)$');
});

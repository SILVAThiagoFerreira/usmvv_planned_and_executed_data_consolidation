function getExcelJS() {
  if (!globalThis.ExcelJS || !globalThis.ExcelJS.Workbook) {
    throw new Error('ExcelJS nao foi carregado.');
  }
  return globalThis.ExcelJS;
}

function hexColor(value) {
  return `FF${String(value).replace('#', '').toUpperCase()}`;
}

function columnLetter(index) {
  let value = index;
  let letters = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    value = Math.floor((value - 1) / 26);
  }
  return letters;
}

function applyHeaderStyle(row, config, highlightFinal, finalColumns) {
  const headerFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: hexColor(config.formatting.header_fill) },
  };
  const finalFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: hexColor(config.formatting.final_fill) },
  };

  row.eachCell((cell, colNumber) => {
    const header = cell.value;
    cell.font = { name: config.formatting.font_name, size: 11, bold: true, color: { argb: 'FF000000' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.fill = highlightFinal && finalColumns.has(header) ? finalFill : headerFill;
    cell.border = {
      top: { style: 'thin', color: { argb: '33223344' } },
      left: { style: 'thin', color: { argb: '33223344' } },
      bottom: { style: 'thin', color: { argb: '33223344' } },
      right: { style: 'thin', color: { argb: '33223344' } },
    };
  });
}

function applyDataStyle(sheet, headers, config, finalColumns) {
  const numericHeaders = new Set(config.formatting.numeric_headers);
  const finalFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: hexColor(config.formatting.final_fill) },
  };

  for (let rowIdx = 2; rowIdx <= sheet.rowCount; rowIdx += 1) {
    const row = sheet.getRow(rowIdx);
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const header = headers[colNumber - 1];
      cell.font = { name: config.formatting.font_name, size: 11, color: { argb: 'FF000000' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      cell.border = {
        top: { style: 'hair', color: { argb: '22445566' } },
        left: { style: 'hair', color: { argb: '22445566' } },
        bottom: { style: 'hair', color: { argb: '22445566' } },
        right: { style: 'hair', color: { argb: '22445566' } },
      };

      if (numericHeaders.has(header) && cell.value !== null && cell.value !== undefined && cell.value !== '') {
        cell.numFmt = getNumericFormatForHeader(header, config);
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }

      if (finalColumns.has(header)) {
        cell.fill = finalFill;
      }
    });
  }
}

function autoFitColumns(sheet, headers, config) {
  const numericHeaders = new Set(config.formatting.numeric_headers);
  const minWidth = config.formatting.min_width;
  const maxWidth = config.formatting.max_width;

  headers.forEach((header, idx) => {
    let maxLength = String(header).length;
    sheet.getColumn(idx + 1).eachCell({ includeEmpty: true }, (cell) => {
      let text = '';
      if (cell.value === null || cell.value === undefined) {
        text = '';
      } else if (numericHeaders.has(header) && typeof cell.value === 'number') {
        text = cell.value.toFixed(header === 'PROFUNDIDADE_FINAL' ? 2 : 3);
      } else {
        text = String(cell.value);
      }
      if (text.length > maxLength) maxLength = text.length;
    });
    sheet.getColumn(idx + 1).width = Math.max(minWidth, Math.min(maxWidth, maxLength + 2));
  });
}

export function getNumericFormatForHeader(header, config) {
  return header === 'PROFUNDIDADE_FINAL'
    ? config.formatting.profundidade_final_format
    : config.formatting.numeric_format;
}

function addTableSheet(workbook, sheetName, headers, rows, config, options = {}) {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = headers.map((header) => ({ header, key: header }));
  rows.forEach((row) => sheet.addRow(row));
  const finalColumns = new Set(options.finalColumns || []);
  applyHeaderStyle(sheet.getRow(1), config, Boolean(options.highlightFinal), finalColumns);
  applyDataStyle(sheet, headers, config, finalColumns);
  autoFitColumns(sheet, headers, config);
  sheet.autoFilter = `A1:${columnLetter(headers.length)}${sheet.rowCount}`;
  return sheet;
}

function addLogSheet(workbook, summary, config, metadata) {
  const sheet = workbook.addWorksheet(config.output.sheets.log, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headerFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: hexColor(config.formatting.header_fill) },
  };
  const sectionFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: hexColor(config.formatting.section_fill) },
  };

  sheet.getCell('A1').value = config.output.labels.pitdev_field_only_indicator_header;
  sheet.getCell('B1').value = config.output.labels.pitdev_field_only_value_header;
  sheet.getCell('D1').value = config.output.labels.pitdev_field_only_context_header;
  sheet.getCell('E1').value = config.output.labels.pitdev_field_only_value_header;

  const metricRows = [
    [config.output.labels.mvv_count, summary.mvvCount],
    [config.output.labels.rd_raw_count, summary.rdRawCount],
    [config.output.labels.rd_unique_count, summary.rdUniqueCount],
    [config.output.labels.rd_matched_count, summary.rdMatchedCount],
    [config.output.labels.rd_missing_count, summary.rdMissingCount],
    [config.output.labels.rd_only_included_count, summary.rdOnlyIncludedCount],
    [config.output.labels.dual_prefix_count, summary.dualPrefixCount],
  ];

  metricRows.forEach(([label, value], idx) => {
    sheet.getCell(`A${idx + 2}`).value = label;
    sheet.getCell(`B${idx + 2}`).value = value;
  });

  const metadataRows = [
    ['Run ID', metadata.runId],
    ['Generated at', metadata.generatedAt],
    ['Config', metadata.configPath],
    ['Output', metadata.outputPath],
    ...(summary.unplannedDepthOptions ? [
      [config.output.labels.unplanned_depth_toe_elevation, summary.unplannedDepthOptions.toeElevation],
      [config.output.labels.unplanned_depth_subdrilling, summary.unplannedDepthOptions.subdrilling],
      [config.output.labels.unplanned_depth_formula, summary.unplannedDepthOptions.formula],
    ] : []),
  ];

  metadataRows.forEach(([label, value], idx) => {
    sheet.getCell(`D${idx + 2}`).value = label;
    sheet.getCell(`E${idx + 2}`).value = value;
  });

  sheet.getCell('A9').value = config.output.labels.missing_title;
  sheet.getCell('D9').value = config.output.labels.rd_only_title;
  sheet.getCell('A9').fill = sectionFill;
  sheet.getCell('D9').fill = sectionFill;
  sheet.getCell('A9').font = { name: config.formatting.font_name, bold: true };
  sheet.getCell('D9').font = { name: config.formatting.font_name, bold: true };

  summary.missingHoles.forEach((hole, idx) => {
    sheet.getCell(`A${idx + 10}`).value = hole;
  });

  summary.rdOnlyHoles.forEach((hole, idx) => {
    sheet.getCell(`D${idx + 10}`).value = hole;
  });

  sheet.getRow(1).eachCell((cell) => {
    cell.font = { name: config.formatting.font_name, size: 11, bold: true };
    cell.fill = headerFill;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  ['A', 'B', 'D', 'E'].forEach((column) => {
    sheet.getColumn(column).width = column === 'B' || column === 'E' ? 24 : 48;
  });

  if (summary.unplannedDepthOptions) {
    sheet.getColumn('E').width = config.formatting.max_width;
    sheet.getColumn('E').alignment = { vertical: 'top', wrapText: true };
  }

  if (summary.matchedExport) {
    addMatchedExportLogSection(sheet, summary.matchedExport, config);
  }

  if (summary.unplannedGeometry?.length) {
    addUnplannedGeometryLogSection(sheet, summary.unplannedGeometry, config);
  }

  sheet.autoFilter = 'A1:B8';
}

// Bloco separado (colunas J:N) com a geometria aplicada a cada furo Added: furo planejado de referência, distância e geometria.
function addUnplannedGeometryLogSection(sheet, entries, config) {
  const labels = config.output.labels;
  const headerFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: hexColor(config.formatting.header_fill) },
  };
  const columns = ['J', 'K', 'L', 'M', 'N'];
  const headers = [
    labels.unplanned_geometry_id,
    labels.unplanned_geometry_nearest_id,
    labels.unplanned_geometry_nearest_geometry,
    labels.unplanned_geometry_distance,
    labels.unplanned_geometry_applied,
  ];

  sheet.getCell('J1').value = labels.unplanned_geometry_title;
  sheet.getCell('J1').fill = headerFill;
  sheet.getCell('J1').font = { name: config.formatting.font_name, size: 11, bold: true };

  headers.forEach((header, idx) => {
    const cell = sheet.getCell(`${columns[idx]}2`);
    cell.value = header;
    cell.fill = headerFill;
    cell.font = { name: config.formatting.font_name, size: 11, bold: true };
  });

  entries.forEach((entry, idx) => {
    const values = [entry.sourceId, entry.nearestId, entry.nearestGeometry, entry.distance, entry.geometry];
    values.forEach((value, col) => {
      sheet.getCell(`${columns[col]}${idx + 3}`).value = value;
    });
  });

  sheet.getColumn('J').width = 24;
  sheet.getColumn('K').width = 24;
  sheet.getColumn('L').width = 28;
  sheet.getColumn('M').width = 20;
  sheet.getColumn('N').width = 28;
}

// Bloco separado (colunas G:H) com o filtro da exportação "somente furos com correspondência Y_RD".
function addMatchedExportLogSection(sheet, matchedExport, config) {
  const labels = config.output.labels;
  const counts = matchedExport.counts;
  const headerFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: hexColor(config.formatting.header_fill) },
  };

  sheet.getCell('G1').value = labels.matched_export_title;
  sheet.getCell('H1').value = labels.matched_export_value_header;
  sheet.getCell('G1').fill = headerFill;
  sheet.getCell('H1').fill = headerFill;
  sheet.getCell('G1').font = { name: config.formatting.font_name, size: 11, bold: true };
  sheet.getCell('H1').font = { name: config.formatting.font_name, size: 11, bold: true };

  const rows = [
    [labels.matched_export_type_mode, matchedExport.typeValues.join(' + ')],
    [labels.matched_export_include_added, matchedExport.includeAdded],
    [labels.matched_export_planned_total, counts.plannedTotal],
    [labels.matched_export_unmatched, counts.plannedUnmatched],
    [labels.matched_export_type_excluded, counts.plannedTypeExcluded],
    [labels.matched_export_added_available, counts.addedAvailable],
    [labels.matched_export_rows, counts.exportedCount],
  ];
  rows.forEach(([label, value], idx) => {
    sheet.getCell(`G${idx + 2}`).value = label;
    sheet.getCell(`H${idx + 2}`).value = value;
  });

  sheet.getColumn('G').width = 60;
  sheet.getColumn('H').width = 28;
}

export async function createWorkbookBuffer({ config, consolidatedRows, rdTreatedRows, summary, metadata }) {
  const ExcelJS = getExcelJS();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MVV RD GitHub Pages';
  workbook.lastModifiedBy = 'MVV RD GitHub Pages';
  workbook.created = new Date();
  workbook.modified = new Date();

  addTableSheet(
    workbook,
    config.output.sheets.consolidated,
    config.columns.consolidated,
    consolidatedRows,
    config,
    { highlightFinal: true, finalColumns: config.formatting.highlight_final_columns },
  );

  addTableSheet(
    workbook,
    config.output.sheets.rd_treated,
    config.columns.rd_treated,
    rdTreatedRows,
    config,
  );

  addLogSheet(workbook, summary, config, metadata);
  return workbook.xlsx.writeBuffer();
}

export async function createMvvPlanWorkbookBuffer({ config, mvvPlanRows }) {
  const ExcelJS = getExcelJS();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MVV RD GitHub Pages';
  workbook.lastModifiedBy = 'MVV RD GitHub Pages';
  workbook.created = new Date();
  workbook.modified = new Date();

  addTableSheet(
    workbook,
    config.output.sheets.mvv_plan,
    config.columns.mvv_plan,
    mvvPlanRows,
    config,
  );

  return workbook.xlsx.writeBuffer();
}

export async function createRdOnlyWorkbookBuffer({ config, rdOnlyRows, columns }) {
  const ExcelJS = getExcelJS();
  if (!Array.isArray(columns) || columns.length < 4) {
    throw new Error('Colunas inválidas para a saída do executado');
  }
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MVV RD GitHub Pages';
  workbook.lastModifiedBy = 'MVV RD GitHub Pages';
  workbook.created = new Date();
  workbook.modified = new Date();

  addTableSheet(
    workbook,
    config.output.sheets.executed,
    columns,
    rdOnlyRows,
    config,
  );

  return workbook.xlsx.writeBuffer();
}

function addPitdevLogSheet(workbook, summary, config, metadata) {
  const sheet = workbook.addWorksheet(config.output.sheets.pitdev_log, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const headerFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: hexColor(config.formatting.header_fill) },
  };
  const sectionFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: hexColor(config.formatting.section_fill) },
  };

  sheet.getCell('A1').value = 'Indicador';
  sheet.getCell('B1').value = 'Valor';
  sheet.getCell('D1').value = 'Campo';
  sheet.getCell('E1').value = 'Valor';
  const metricRows = [
    [config.output.labels.pitdev_field_count, summary.fieldCount],
    ['Furos no plano', summary.planCount],
    [config.output.labels.pitdev_matched_count, summary.matchedCount],
    [config.output.labels.pitdev_field_without_plan_count, summary.fieldWithoutPlanCount],
    [config.output.labels.pitdev_plan_without_field_count, summary.planWithoutFieldCount],
  ];
  metricRows.forEach(([label, value], index) => {
    sheet.getCell(`A${index + 2}`).value = label;
    sheet.getCell(`B${index + 2}`).value = value;
  });

  const metadataRows = [
    ['Levantamento', metadata.fieldFile],
    ['Plano', metadata.planFile],
    ['Aba do plano', metadata.planSheet],
    ['Formula', metadata.angleFormula],
    [config.output.labels.pitdev_toe_suggestion, metadata.suggestedToeElevation],
    [config.output.labels.pitdev_toe_suggestion_column, metadata.suggestedToeColumn],
    [config.output.labels.pitdev_toe_suggestion_frequency, metadata.suggestedToeFrequency],
    [config.output.labels.pitdev_toe_suggestion_valid_count, metadata.suggestedToeValidCount],
    [config.output.labels.pitdev_toe_suggestion_tie_break, metadata.suggestedToeTieBreak],
    ['Gerado em', metadata.generatedAt],
    ['Arquivo', metadata.outputPath],
  ];
  metadataRows.forEach(([label, value], index) => {
    sheet.getCell(`D${index + 2}`).value = label;
    sheet.getCell(`E${index + 2}`).value = value;
  });

  sheet.getCell('A13').value = config.output.labels.pitdev_field_without_plan_title;
  sheet.getCell('D13').value = config.output.labels.pitdev_plan_without_field_title;
  sheet.getCell('A13').fill = sectionFill;
  sheet.getCell('D13').fill = sectionFill;
  sheet.getCell('A13').font = { name: config.formatting.font_name, bold: true };
  sheet.getCell('D13').font = { name: config.formatting.font_name, bold: true };
  summary.fieldWithoutPlan.forEach((id, index) => {
    sheet.getCell(`A${index + 14}`).value = id;
  });
  summary.planWithoutField.forEach((id, index) => {
    sheet.getCell(`D${index + 14}`).value = id;
  });

  sheet.getRow(1).eachCell((cell) => {
    cell.font = { name: config.formatting.font_name, size: 11, bold: true };
    cell.fill = headerFill;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  ['A', 'D'].forEach((column) => { sheet.getColumn(column).width = 48; });
  ['B', 'E'].forEach((column) => { sheet.getColumn(column).width = 30; });
}

export async function createPitdevWorkbookBuffer({ config, pitdevRows, summary, metadata }) {
  const ExcelJS = getExcelJS();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MVV O-PitDev GitHub Pages';
  workbook.lastModifiedBy = 'MVV O-PitDev GitHub Pages';
  workbook.created = new Date();
  workbook.modified = new Date();

  addTableSheet(
    workbook,
    config.output.sheets.pitdev_consolidated,
    config.columns.pitdev_consolidated,
    pitdevRows,
    config,
    { highlightFinal: true, finalColumns: ['Ângulo do talude'] },
  );
  addPitdevLogSheet(workbook, summary, config, metadata);
  return workbook.xlsx.writeBuffer();
}

function addPitdevFieldOnlyLogSheet(workbook, summary, config, metadata) {
  const sheet = workbook.addWorksheet(config.output.sheets.pitdev_field_only_log, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const headerFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: hexColor(config.formatting.header_fill) },
  };

  sheet.getCell('A1').value = 'Indicador';
  sheet.getCell('B1').value = 'Valor';
  sheet.getCell('D1').value = 'Campo';
  sheet.getCell('E1').value = 'Valor';

  sheet.getCell('A2').value = config.output.labels.pitdev_field_only_count;
  sheet.getCell('B2').value = summary.fieldOnlyCount;

  const metadataEntries = [
    [config.output.labels.pitdev_field_only_source_label, metadata.fieldFile],
    [config.output.labels.pitdev_field_only_generated_label, metadata.generatedAt],
    [config.output.labels.pitdev_field_only_file_label, metadata.outputPath],
  ];
  if (summary.diameterIncluded) {
    metadataEntries.push([config.output.labels.pitdev_field_only_diameter_label, summary.diameter]);
  }
  if (summary.depthIncluded) {
    metadataEntries.push(
      [config.output.labels.pitdev_field_only_toe_label, summary.toeElevation],
      [config.output.labels.pitdev_field_only_subdrilling_label, summary.subdrilling],
      [config.output.labels.pitdev_field_only_depth_formula_label, config.output.labels.pitdev_field_only_depth_formula],
    );
  }
  metadataEntries.forEach(([label, value], index) => {
    sheet.getCell(`D${index + 2}`).value = label;
    sheet.getCell(`E${index + 2}`).value = value;
  });

  sheet.getRow(1).eachCell((cell) => {
    cell.font = { name: config.formatting.font_name, size: 11, bold: true };
    cell.fill = headerFill;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  ['A', 'D'].forEach((column) => { sheet.getColumn(column).width = 34; });
  ['B', 'E'].forEach((column) => { sheet.getColumn(column).width = 42; });
}

export async function createPitdevFieldOnlyWorkbookBuffer({ config, pitdevFieldOnlyRows, columns = config.columns.pitdev_field_only, summary, metadata }) {
  const ExcelJS = getExcelJS();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MVV O-PitDev GitHub Pages';
  workbook.lastModifiedBy = 'MVV O-PitDev GitHub Pages';
  workbook.created = new Date();
  workbook.modified = new Date();

  addTableSheet(
    workbook,
    config.output.sheets.pitdev_field_only,
    columns,
    pitdevFieldOnlyRows,
    config,
  );
  addPitdevFieldOnlyLogSheet(workbook, summary, config, metadata);
  return workbook.xlsx.writeBuffer();
}

import { useState, useRef, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import {
  Upload,
  Download,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  FlaskConical,
  Sparkles,
  HelpCircle,
  Loader2,
  RefreshCw,
  Building2,
  GraduationCap
} from "lucide-react";
import {
  downloadLabScheduleExcelTemplate,
  parseAndValidateLabScheduleFile,
  commitImportedLabSchedules,
  ParsedLabScheduleRow,
  getDayName
} from "@/lib/labScheduleImportService";
import { useDarkMode } from "@/context/DarkModeContext";

interface ImportLabScheduleModalProps {
  open: boolean;
  onClose: () => void;
  semesterType: 'odd' | 'even';
  initialFile?: File | null;
  onSuccess: () => void;
}

export function ImportLabScheduleModal({
  open,
  onClose,
  semesterType: initialSemesterType,
  initialFile,
  onSuccess,
}: ImportLabScheduleModalProps) {
  const { isDark } = useDarkMode();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [semesterType, setSemesterType] = useState<'odd' | 'even'>(initialSemesterType);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Parsing result states
  const [parseResults, setParseResults] = useState<{
    rows: ParsedLabScheduleRow[];
    totalSlotsToCreate: number;
    validRowCount: number;
    invalidRowCount: number;
    conflictRowCount: number;
    labsInvolved: string[];
    classesInvolved: string[];
  } | null>(null);

  const [overwriteConflicts, setOverwriteConflicts] = useState(true);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);

  useEffect(() => {
    setSemesterType(initialSemesterType);
  }, [initialSemesterType]);

  useEffect(() => {
    if (open && initialFile) {
      processFile(initialFile);
    } else if (!open) {
      setSelectedFile(null);
      setParseResults(null);
    }
  }, [open, initialFile]);

  const handleDownloadTemplate = async (format: 'xlsx' | 'csv' = 'xlsx') => {
    setDownloadingTemplate(true);
    try {
      await downloadLabScheduleExcelTemplate(semesterType, format);
      toast.success(`Lab Schedule template (${format.toUpperCase()}) downloaded successfully!`);
    } catch (e: any) {
      console.error("Error downloading template:", e);
      toast.error(e?.message || "Failed to generate Excel template.");
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const processFile = async (file: File) => {
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!name.endsWith('.xlsx') && !name.endsWith('.xls') && !name.endsWith('.csv')) {
      toast.error("Please upload a valid Excel (.xlsx, .xls) or CSV (.csv) file.");
      return;
    }

    setSelectedFile(file);
    setIsParsing(true);
    try {
      const buffer = await file.arrayBuffer();
      const results = await parseAndValidateLabScheduleFile(buffer, semesterType);
      setParseResults(results);

      if (results.invalidRowCount > 0) {
        toast.warning(`File parsed with ${results.invalidRowCount} invalid row(s). Review errors below.`);
      } else if (results.conflictRowCount > 0) {
        toast.info(`Found ${results.conflictRowCount} row(s) with slot conflicts.`);
      } else {
        toast.success(`Validated ${results.rows.length} rows successfully! Ready to import.`);
      }
    } catch (err: any) {
      console.error("Failed to parse file:", err);
      toast.error(err?.message || "Failed to parse lab schedule spreadsheet.");
      setParseResults(null);
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const handleCommit = async () => {
    if (!parseResults || parseResults.rows.length === 0) return;

    setIsCommitting(true);
    try {
      const res = await commitImportedLabSchedules(parseResults.rows, {
        overwriteConflicts,
      });

      toast.success(`Successfully imported ${res.insertedCount} lab schedule period(s)!`);
      if (res.overwrittenCount > 0) {
        toast.info(`Overwrote ${res.overwrittenCount} conflicting prior slot(s).`);
      }

      onSuccess();
      handleClose();
    } catch (err: any) {
      console.error("Error committing lab schedules:", err);
      toast.error(err?.message || "Failed to save lab schedules to database.");
    } finally {
      setIsCommitting(false);
    }
  };

  const handleClose = () => {
    setSelectedFile(null);
    setParseResults(null);
    onClose();
  };

  const validRowsToImport = parseResults
    ? parseResults.rows.filter(r => r.isValid && (overwriteConflicts || r.conflicts.length === 0))
    : [];

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-2xl border-2">
        <DialogHeader className="p-4 sm:p-6 pb-4 border-b bg-muted/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 rounded-xl">
                  <FlaskConical className="h-5 w-5" />
                </div>
                <DialogTitle className="text-xl font-bold">Import Lab Schedules from Excel</DialogTitle>
                <Badge variant="outline" className="ml-2 uppercase font-bold text-xs bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200">
                  {semesterType} Semester
                </Badge>
              </div>
              <DialogDescription className="text-xs text-muted-foreground">
                Upload your lab allocation spreadsheet to configure manual lab hours for all classes in bulk.
              </DialogDescription>
            </div>

            {/* Semester Switcher */}
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                size="sm"
                variant={semesterType === 'odd' ? 'default' : 'outline'}
                onClick={() => {
                  setSemesterType('odd');
                  if (selectedFile) processFile(selectedFile);
                }}
                className={`h-8 px-3 text-xs font-bold rounded-lg ${semesterType === 'odd' ? 'bg-indigo-600 text-white' : ''}`}
              >
                Odd Sem
              </Button>
              <Button
                size="sm"
                variant={semesterType === 'even' ? 'default' : 'outline'}
                onClick={() => {
                  setSemesterType('even');
                  if (selectedFile) processFile(selectedFile);
                }}
                className={`h-8 px-3 text-xs font-bold rounded-lg ${semesterType === 'even' ? 'bg-emerald-600 text-white' : ''}`}
              >
                Even Sem
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* STEP 1: Template Download Callout */}
          <div className="p-4 bg-gradient-to-r from-indigo-50/80 via-blue-50/50 to-indigo-50/80 dark:from-indigo-950/30 dark:via-slate-900/40 dark:to-indigo-950/30 border border-indigo-100 dark:border-indigo-900/60 rounded-xl shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-bold text-sm text-indigo-950 dark:text-indigo-200">
                <FileSpreadsheet className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span>Download Lab Allocation Template</span>
              </div>
              <p className="text-xs text-muted-foreground max-w-xl">
                The Excel file includes sample allocations, instructions, and reference sheets listing all available labs, departments, and curriculum lab subjects.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleDownloadTemplate('csv')}
                disabled={downloadingTemplate}
                className="h-9 px-3 text-xs font-semibold rounded-lg bg-white dark:bg-slate-800"
              >
                CSV (.csv)
              </Button>
              <Button
                size="sm"
                onClick={() => handleDownloadTemplate('xlsx')}
                disabled={downloadingTemplate}
                className="h-9 px-4 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm flex items-center gap-1.5"
              >
                {downloadingTemplate ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>Excel (.xlsx)</span>
              </Button>
            </div>
          </div>

          {/* STEP 2: Drag & Drop Dropzone */}
          {!parseResults && (
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-8 sm:p-12 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-3 ${
                dragOver
                  ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 scale-[0.99]'
                  : 'border-border/80 hover:border-indigo-400 hover:bg-muted/30 bg-muted/10'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="p-3.5 bg-indigo-100 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 rounded-2xl shadow-inner">
                {isParsing ? (
                  <Loader2 className="h-7 w-7 animate-spin" />
                ) : (
                  <Upload className="h-7 w-7" />
                )}
              </div>
              <div>
                <p className="font-bold text-base text-foreground">
                  {isParsing ? "Reading and validating spreadsheet..." : "Click or drag & drop Excel / CSV file"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Supports .xlsx, .xls, and .csv files. Columns: Lab Name, Day, Periods, Department, Year, Section, Subject Name.
                </p>
              </div>
            </div>
          )}

          {/* STEP 3: Preview and Validation Results */}
          {parseResults && (
            <div className="space-y-4">
              {/* Summary Metrics Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-card border shadow-sm">
                  <p className="text-[11px] font-semibold text-muted-foreground">Total Rows</p>
                  <p className="text-xl font-bold mt-0.5">{parseResults.rows.length} rows</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">{parseResults.totalSlotsToCreate} period slot(s)</p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                  <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Ready to Import</p>
                  <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {validRowsToImport.length} rows
                  </p>
                  <p className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80 mt-0.5">
                    {parseResults.validRowCount} without conflict
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">Slot Conflicts</p>
                  <p className="text-xl font-bold text-amber-700 dark:text-amber-400 mt-0.5">{parseResults.conflictRowCount} rows</p>
                  <p className="text-[10px] text-amber-600/80 dark:text-amber-400/80 mt-0.5">
                    {overwriteConflicts ? 'Will overwrite' : 'Will skip'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
                  <p className="text-[11px] font-semibold text-rose-800 dark:text-rose-300">Errors</p>
                  <p className="text-xl font-bold text-rose-700 dark:text-rose-400 mt-0.5">{parseResults.invalidRowCount} rows</p>
                  <p className="text-[10px] text-rose-600/80 dark:text-rose-400/80 mt-0.5">Cannot be imported</p>
                </div>
              </div>

              {/* Scope & Overwrite Setting */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 bg-muted/40 rounded-xl border">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="overwrite"
                    checked={overwriteConflicts}
                    onCheckedChange={(checked) => setOverwriteConflicts(Boolean(checked))}
                  />
                  <Label htmlFor="overwrite" className="text-xs font-semibold cursor-pointer">
                    Overwrite conflicting lab slots in database (replaces previous allocation at that period)
                  </Label>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedFile(null);
                    setParseResults(null);
                  }}
                  className="h-8 text-xs font-bold text-muted-foreground hover:text-foreground"
                >
                  <RefreshCw className="h-3 w-3 mr-1.5" />
                  Upload Different File
                </Button>
              </div>

              {/* Table Preview */}
              <div className="border rounded-xl overflow-hidden bg-card shadow-sm">
                <ScrollArea className="h-[280px]">
                  <Table>
                    <TableHeader className="bg-muted/70 sticky top-0 z-10 backdrop-blur-sm">
                      <TableRow>
                        <TableHead className="w-12 text-center text-xs">#</TableHead>
                        <TableHead className="text-xs">Lab Name</TableHead>
                        <TableHead className="text-xs">Day & Periods</TableHead>
                        <TableHead className="text-xs">Class</TableHead>
                        <TableHead className="text-xs">Subject</TableHead>
                        <TableHead className="text-xs text-right">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {parseResults.rows.map((row) => {
                        const hasErrors = !row.isValid;
                        const hasConflicts = row.conflicts.length > 0;

                        return (
                          <TableRow
                            key={row.rowNumber}
                            className={`text-xs hover:bg-muted/30 ${
                              hasErrors
                                ? 'bg-rose-50/30 dark:bg-rose-950/20'
                                : hasConflicts
                                ? 'bg-amber-50/20 dark:bg-amber-950/10'
                                : ''
                            }`}
                          >
                            <TableCell className="text-center font-bold text-muted-foreground">
                              {row.rowNumber}
                            </TableCell>
                            <TableCell>
                              <div className="font-semibold text-foreground truncate max-w-[180px]" title={row.matchedLabName || row.rawLabName}>
                                {row.matchedLabName || row.rawLabName || "—"}
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="font-semibold text-indigo-600 dark:text-indigo-400">
                                {row.dayOfWeek ? getDayName(row.dayOfWeek) : row.rawDay}
                              </div>
                              <div className="text-[10px] text-muted-foreground font-mono">
                                {row.rawPeriods} ({row.slotNumbers.length}h)
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="font-bold text-foreground">
                                {row.departmentName} Yr {row.year} Sec {row.section}
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="truncate max-w-[200px] text-muted-foreground" title={row.subjectName}>
                                {row.subjectName}
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              {hasErrors ? (
                                <Badge variant="destructive" className="text-[10px] py-0 px-2 font-bold" title={row.errors.join('; ')}>
                                  {row.errors[0]}
                                </Badge>
                              ) : hasConflicts ? (
                                <Badge variant="outline" className="text-[10px] py-0 px-2 font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-300" title={row.conflicts.map(c => c.description).join('; ')}>
                                  {overwriteConflicts ? 'Conflict (Will Overwrite)' : 'Conflict (Will Skip)'}
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px] py-0 px-2 font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300">
                                  Valid
                                </Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </ScrollArea>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="p-4 border-t bg-muted/30 flex items-center justify-between gap-3 sm:justify-between">
          <Button
            variant="outline"
            onClick={handleClose}
            disabled={isCommitting}
            className="h-10 px-4 text-xs font-semibold rounded-xl"
          >
            Cancel
          </Button>

          {parseResults && (
            <Button
              onClick={handleCommit}
              disabled={isCommitting || validRowsToImport.length === 0}
              className="h-10 px-6 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-md flex items-center gap-2"
            >
              {isCommitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Importing Schedules...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    Import {validRowsToImport.length} Lab Schedule{validRowsToImport.length > 1 ? 's' : ''} ({validRowsToImport.reduce((a, b) => a + b.slotNumbers.length, 0)} slots)
                  </span>
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

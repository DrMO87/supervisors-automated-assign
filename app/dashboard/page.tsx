'use client';

import { useState, useRef } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { WeeklyScheduleGrid } from '@/components/dashboard/weekly-schedule-grid';
import { WeekNavigator } from '@/components/dashboard/week-navigator';
import { StaffSidebar } from '@/components/dashboard/staff-sidebar';
import { AiQueryBox } from '@/components/dashboard/ai-query-box';
import { DashboardMetrics } from '@/components/dashboard/dashboard-metrics';
import { ChevronLeft, ChevronRight, Calendar, Download, Upload, Loader2, Sparkles, CheckCircle, Save, RotateCcw, MessageCircle, ArrowRightLeft, Trash2, Users, X, Shield } from 'lucide-react';
import { DndContext, DragEndEvent, DragStartEvent, pointerWithin, DragOverlay } from '@dnd-kit/core';
import { StaffItemUI } from '@/components/dashboard/draggable-staff-item';
import { AutomatedSwapSuggestionsModal } from '@/components/dashboard/automated-swap-suggestions-modal';
import { WeeklyBackupModal } from '@/components/dashboard/weekly-backup-modal';
import { supabase } from '@/lib/supabase/client';
import { useSchedulingStore } from '@/lib/stores/scheduling-store';
import { startOfWeek } from 'date-fns';
import { generateAssignmentReport, downloadFile, parseScheduleImportCSV } from '@/lib/utils/csv-helpers';
import { getPeriodFromTime, getSessionPeriod, areSessionsInSamePeriod, timesOverlap } from '@/types/database.types';
import { useExamPeriod } from '@/lib/hooks/exam-period-context';
import { DrMoModal } from '@/components/assignments/dr-mo-modal';
import { useDrMoAvailability } from '@/components/assignments/use-dr-mo';

export default function DashboardPage() {
  const { activePeriod } = useExamPeriod();
  const [currentWeekStart, setCurrentWeekStart] = useState(startOfWeek(new Date(), { weekStartsOn: 6 }));
  const [isWeeklyBackupOpen, setIsWeeklyBackupOpen] = useState(false);

  const { 
    examSessions, 
    setExamSessions, 
    staff, 
    setStaff,
    rooms, 
    systemSettings, 
    getSessionsByWeek,
    periodFreeStaff
  } = useSchedulingStore();
  const [activeStaff, setActiveStaff] = useState<any>(null);
  const [isAssigning, setIsAssigning] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [assignScope, setAssignScope] = useState<'all' | 'final' | 'oral' | 'reserve'>('all');
  const [assignFreeResult, setAssignFreeResult] = useState<string | null>(null);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isSwapModalOpen, setIsSwapModalOpen] = useState(false);
  const [isMobileStaffOpen, setIsMobileStaffOpen] = useState(false);
  // Dr. Mo Optimization (super administrators, local version): opens by its button, or right after Auto Assign
  const drMoStatus = useDrMoAvailability();
  const [isDrMoOpen, setIsDrMoOpen] = useState(false);
  const [drMoAutoRun, setDrMoAutoRun] = useState(false);
  const [drMoIntro, setDrMoIntro] = useState<string | undefined>(undefined);

  // Calculate the 6 working days of the week starting from currentWeekStart
  const weekDates = Array.from({ length: 6 }).map((_, i) => {
    const d = new Date(currentWeekStart);
    d.setDate(d.getDate() + i);
    // Ensure consistent YYYY-MM-DD local format
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });

  const handleBackupData = async () => {
    if (!confirm('This will create a backup of your current schedule and staff workload scores. Continue?')) return;
    setIsBackingUp(true);
    try {
      const response = await fetch('/api/backup/create', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Backup failed');
      alert('Data backed up successfully!');
    } catch (error: any) {
      alert(error.message);
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleRestoreData = async () => {
    if (!confirm('WARNING: This will overwrite your current schedule and restore the last backup. Proceed?')) return;
    setIsRestoring(true);
    try {
      const response = await fetch('/api/backup/restore', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Restore failed');
      alert('Data restored successfully!');
      setTimeout(() => window.location.reload(), 1000);
    } catch (error: any) {
      alert(error.message);
    } finally {
      setIsRestoring(false);
    }
  };

  const handleAutoAssign = async () => {
    const isMidterm = activePeriod?.semester_type === 'Midterm';
    const periodLabel = isMidterm ? 'Midterm Exams ONLY (no oral)' : 'Final & Oral Exams';
    const policy = activePeriod?.availability_policy || (activePeriod?.ignore_staff_working_days ? 'cap_days_per_week' : 'respect_all_off_days');
    const customDaysLabel = policy === 'cap_days_per_week'
      ? ` (Flexible mode: max ${activePeriod?.custom_days_per_week || 5} days/week)`
      : policy === 'smart_dates_priority'
      ? ' (Smart dates priority)'
      : ' (Strict off-days)';

    const confirmMsg = `This will auto-assign ${periodLabel} for this week${customDaysLabel} according to rules configured on the Home Screen. Continue?`;
    
    if (!confirm(confirmMsg)) {
      return;
    }

    setIsAssigning(true);
    setAssignFreeResult(null);

    try {
      const endpoint = '/api/assignments/auto-assign';
      const payload = {
        weekStart: weekDates[0] || currentWeekStart.toISOString(),
        assignmentScope: isMidterm ? 'midterm' : 'all',
        availabilityPolicy: activePeriod?.availability_policy,
        oralExamAssignmentMode: activePeriod?.oral_exam_assignment_mode,
        reserveSupervisorsTarget: activePeriod?.reserve_supervisors_target,
        reserveAssistantsTarget: activePeriod?.reserve_assistants_target,
        ignoreStaffAvailableDays: activePeriod?.ignore_staff_working_days,
        maxDaysPerWeek: activePeriod?.custom_days_per_week,
      };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Assignment failed');
      }

      setAssignFreeResult(data.message || `Successfully assigned!`);

      if (drMoStatus.state === 'ready') {
        // Scheduling is done: run Dr. Mo Optimization on this week and show its report. The page refreshes when the window closes.
        setDrMoIntro(data.message || 'Auto-assignment finished.');
        setDrMoAutoRun(true);
        setIsDrMoOpen(true);
      } else {
        // Reload page to reflect changes
        setTimeout(() => {
          window.location.reload();
        }, 2000);
      }
    } catch (error: any) {
      console.error('Assignment error:', error);
      alert(error.message || 'Failed to auto-assign');
    } finally {
      setIsAssigning(false);
    }
  };

  const handleResetWeek = async () => {
    if (!confirm('Are you sure you want to completely RESET all assignments (including manual ones) and reserves for this week? This action cannot be undone.')) {
      return;
    }

    setIsResetting(true);
    try {
      const response = await fetch('/api/assignments/reset-week', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weekStart: weekDates[0] || currentWeekStart.toISOString() }),
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to reset week');

      // Refresh data
      alert('Successfully reset assignments and reserves for this week.');
      setTimeout(() => {
        window.location.reload();
      }, 500);
    } catch (err: any) {
      console.error('Reset week error:', err);
      alert(err.message || 'Failed to reset week');
    } finally {
      setIsResetting(false);
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    if (active.data.current?.type === 'staff') {
      setActiveStaff(active.data.current.staff);
    }
  };

  const handlePreviousWeek = () => {
    const newDate = new Date(currentWeekStart);
    newDate.setDate(newDate.getDate() - 7);
    setCurrentWeekStart(newDate);
  };

  const handleNextWeek = () => {
    const newDate = new Date(currentWeekStart);
    newDate.setDate(newDate.getDate() + 7);
    setCurrentWeekStart(newDate);
  };

  const handleToday = () => {
    setCurrentWeekStart(startOfWeek(new Date(), { weekStartsOn: 6 }));
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveStaff(null);
    const { active, over } = event;
    if (!over) return; // Dropped outside valid droppable area

    const staffData = active.data.current?.staff;
    const sessionData = over.data.current?.session;

    if (!staffData || !sessionData) return;

    // Check current assignments
    const headExists = sessionData.assignments?.some((a: any) => a.role === 'Head_Supervisor');
    const examExists = sessionData.assignments?.some((a: any) => a.role === 'Exam_Supervisor');

    let targetRole = 'Assistant';
    
    // Base the dragged role strictly on their supervision_role
    if (staffData.supervision_role === 'Exam Supervisor' || staffData.supervision_role === 'Invigilator / Exam Supervisor') {
      targetRole = !examExists ? 'Exam_Supervisor' : 'Assistant';
    } else if (staffData.supervision_role === 'Committees Supervisor') {
      targetRole = !headExists ? 'Head_Supervisor' : 'Assistant';
    }

    // Check if staff is already a reserve for this period
    const sessionPeriod = getSessionPeriod(sessionData, examSessions);
    const isReserve = periodFreeStaff.some(
      r => r.staff_id === staffData.id && r.exam_date === sessionData.exam_date && (
        r.period === sessionPeriod ||
        r.start_time === sessionData.start_time ||
        timesOverlap(r.start_time, undefined, sessionData.start_time, sessionData.end_time)
      )
    );

    if (isReserve) {
      alert(`${staffData.name} is already assigned as a Reserve for this period. Please remove them from reserves first.`);
      return;
    }

    // STRICT CHECK: Only Committees Supervisors can oversee multiple rooms at the same time
    const isCommitteeSupervisor = staffData.supervision_role === 'Committees Supervisor' || targetRole === 'Head_Supervisor';
    if (!isCommitteeSupervisor) {
      const isAlreadyInAnotherRoom = examSessions.some((s: any) => {
        if (s.id === sessionData.id || s.exam_date !== sessionData.exam_date) return false;
        if (!areSessionsInSamePeriod(s, sessionData, examSessions)) return false;
        // Check if it's the SAME room (co-located exams sharing the room)
        const isSameRoom = Boolean(
          (s.room_id && sessionData.room_id && s.room_id === sessionData.room_id) ||
          (s.room?.room_name && sessionData.room?.room_name &&
           s.room.room_name.trim().toLowerCase() === sessionData.room.room_name.trim().toLowerCase()) ||
          ((s as any).room_name && (sessionData as any).room_name &&
           (s as any).room_name.trim().toLowerCase() === (sessionData as any).room_name.trim().toLowerCase())
        );
        if (isSameRoom) return false; // Allowed! Not a conflict if in the same room.

        const differentRoom = true;
        return differentRoom && s.assignments?.some((a: any) => a.staff_id === staffData.id);
      });

      if (isAlreadyInAnotherRoom) {
        alert(`Cannot assign ${staffData.name}: They are already assigned to another room during Period ${sessionPeriod}. Only Committees Supervisors can oversee multiple rooms at the same time.`);
        return;
      }
    }

    try {
      // Create assignment
      const { data, error } = await supabase.from('assignments').insert({
        exam_session_id: sessionData.id,
        staff_id: staffData.id,
        role: targetRole,
        is_manual_override: true,
      }).select('*, staff:staff(*)').single();

      if (error) throw error;

      // The staff score is automatically recalculated in the DB by the trigger `tr_sync_staff_score`.
      // We just fetch the updated score to reflect it in the UI immediately.
      const { data: updatedStaffDb } = await supabase.from('staff').select('current_score').eq('id', staffData.id).single();
      const newScore = updatedStaffDb?.current_score ?? staffData.current_score;

      // Update local store immediately to show the new assignment on the grid
      const updatedSessions = examSessions.map((session: any) => {
        if (session.id === sessionData.id) {
          return {
            ...session,
            assignments: [...(session.assignments || []), data]
          };
        }
        return session;
      });
      setExamSessions(updatedSessions);

      // Also update the staff's historical score in the sidebar live
      const updatedStaff = staff.map((s: any) => 
        s.id === staffData.id ? { ...s, current_score: newScore } : s
      );
      setStaff(updatedStaff);

    } catch (err: any) {
      console.error('Drag and Drop Error:', err);
      alert(err.message || 'Failed to assign staff');
    }
  };

  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!confirm('WARNING: This will overwrite your existing assignments for the sessions matched in this Excel file. Proceed?')) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setIsImporting(true);
    const weekSessions = getSessionsByWeek(currentWeekStart);

    try {
      const result = await parseScheduleImportCSV(file, staff, weekSessions, rooms);

      if (!result.success || result.errors.length > 0) {
        alert('Import issues detected:\\n\\n' + result.errors.join('\\n'));
        if (!result.success) return; // if completely failed
      }

      if (result.affectedSessionIds.length === 0) {
        alert('No matching exam sessions found in this week.\\nPlease ensure the Date, Time, Room, and Subject perfectly match.');
        return;
      }

      // Delete existing assignments for affected sessions
      const { error: deleteError } = await supabase
        .from('assignments')
        .delete()
        .in('exam_session_id', result.affectedSessionIds);

      if (deleteError) throw deleteError;

      // Insert new assignments
      if (result.assignmentsToInsert.length > 0) {
        const { error: insertError } = await supabase
          .from('assignments')
          .insert(result.assignmentsToInsert);

        if (insertError) throw insertError;
      }

      alert(`Successfully imported schedule!\n\n- Updated ${result.affectedSessionIds.length} exam sessions.\n- Assigned a total of ${result.assignmentsToInsert.length} staff roles.`);
      
      // Reload the page to securely refresh all nested assignment data in the grid
      setTimeout(() => window.location.reload(), 1000);

    } catch (error: any) {
      console.error(error);
      alert('Import failed: ' + error.message);
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExportWeekExcel = () => {
    const weekSessions = getSessionsByWeek(currentWeekStart);
    if (!weekSessions || weekSessions.length === 0) {
      alert("No sessions found in the current week to export.");
      return;
    }

    const weekAssignments: any[] = [];
    weekSessions.forEach(session => {
      session.assignments?.forEach((a: any) => {
        weekAssignments.push({
          id: a.id,
          exam_session_id: a.exam_session_id,
          staff_id: a.staff_id,
          role: a.role,
          assigned_at: a.assigned_at,
          assigned_by: a.assigned_by,
          is_manual_override: a.is_manual_override
        });
      });
    });

    const ratiosSetting = systemSettings?.find(s => s.setting_key === 'staffing_ratios');
    const staffingRatios = ratiosSetting?.setting_value || { ranges: [] };

    const calendarRulesSetting = systemSettings?.find(s => s.setting_key === 'calendar_rules');
    const calendarRules = calendarRulesSetting?.setting_value || [];

    // Group the violations of this week's sessions
    const weekViolations: string[] = [];
    weekSessions.forEach(session => {
      const sessionConflicts = useSchedulingStore.getState().getSessionConflicts(session.id);
      sessionConflicts.forEach(c => {
        weekViolations.push(`${c.type}: ${c.message} (Session: ${session.subject_name})`);
      });
    });

    const blob = generateAssignmentReport(
      weekAssignments,
      weekViolations,
      staff,
      weekSessions,
      rooms,
      staffingRatios,
      calendarRules
    );

    const dateLabel = currentWeekStart.toISOString().split('T')[0];
    downloadFile(blob, `weekly_schedule_report_${dateLabel}.xlsx`);
  };

  return (
    <DndContext collisionDetection={pointerWithin} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="flex bg-white h-[calc(100vh-3.5rem)] md:h-[calc(100vh-4rem)] overflow-hidden -m-4 sm:-m-6 lg:-m-8">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-gray-50">
          <PageHeader
            title="Weekly Schedule Dashboard"
            description="View and manage exam supervision assignments"
            actions={
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pb-1 sm:flex-wrap w-full max-w-[calc(100vw-3rem)] overflow-x-hidden">

                {/* ── Status feedback ── */}
                {assignFreeResult && (
                  <span className="text-xs text-emerald-700 flex items-center gap-1 font-semibold bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200 shadow-sm">
                    <CheckCircle className="w-3.5 h-3.5" /> {assignFreeResult}
                  </span>
                )}

                {/* ── Group 1: Navigation ── */}
                <div className="flex flex-wrap sm:flex-nowrap justify-center items-center rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden divide-x divide-gray-200">
                  <input
                    type="file"
                    accept=".csv, .xlsx, .xls"
                    className="hidden"
                    ref={fileInputRef}
                    onChange={handleImportExcel}
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isImporting}
                    title="Import manually edited Schedule Excel"
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    {isImporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    Import
                  </button>
                  <button
                    onClick={handleExportWeekExcel}
                    disabled={getSessionsByWeek(currentWeekStart).length === 0 || isImporting}
                    title="Export this week to Excel"
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export
                  </button>
                  <button
                    onClick={handleToday}
                    title="Jump to current week"
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-colors"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Today
                  </button>
                </div>

                {/* ── Group 2: Smart Tools & Backups ── */}
                <div className="flex justify-center items-center rounded-lg border border-primary-200 bg-primary-50 shadow-sm overflow-hidden divide-x divide-primary-200">
                  <button
                    onClick={() => setIsSwapModalOpen(true)}
                    title="Auto-suggest swaps for staff assigned on off-days"
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-primary-700 hover:bg-primary-100 transition-colors"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    Smart Swaps
                  </button>
                  <button
                    onClick={() => setIsWeeklyBackupOpen(true)}
                    title="Manage automatic & manual weekly period backups"
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-700 bg-indigo-50/50 hover:bg-indigo-100 transition-colors"
                  >
                    <Shield className="w-3.5 h-3.5 text-indigo-600" />
                    Weekly Backups
                  </button>
                </div>


                {/* ── Group 3: Auto-Assign (primary action) ── */}
                <div className="flex flex-wrap sm:flex-nowrap justify-center items-center rounded-lg overflow-hidden shadow-sm border border-indigo-600 divide-x divide-indigo-500">
                  <div className="bg-indigo-700/90 text-white text-xs font-semibold px-3 py-2 flex items-center gap-1.5">
                    <span>Period:</span>
                    <span className="font-bold text-gold-300">
                      {activePeriod?.semester_type === 'Midterm' ? 'Midterm (No Oral)' : 'Final & Oral'}
                    </span>
                    {activePeriod?.ignore_staff_working_days && (
                      <span className="text-[10px] bg-amber-400/20 text-amber-200 px-1.5 py-0.5 rounded border border-amber-300/30">
                        Max {activePeriod.custom_days_per_week || 5}d/wk
                      </span>
                    )}
                  </div>
                  <button
                    onClick={handleAutoAssign}
                    disabled={isAssigning || getSessionsByWeek(currentWeekStart).length === 0}
                    className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {isAssigning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    Auto Assign
                  </button>
                  {drMoStatus.state !== 'hidden' && drMoStatus.state !== 'loading' && (
                    <button
                      onClick={() => { setDrMoIntro(undefined); setDrMoAutoRun(false); setIsDrMoOpen(true); }}
                      disabled={getSessionsByWeek(currentWeekStart).length === 0}
                      title="Optimize this week's assignments: fairer workload, fewer staff running between buildings"
                      className="flex items-center gap-1.5 px-3 py-2 bg-indigo-800 text-white text-xs font-semibold hover:bg-indigo-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-gold-300" />
                      Dr. Mo Optimization
                    </button>
                  )}
                  <button
                    onClick={handleResetWeek}
                    disabled={isResetting || getSessionsByWeek(currentWeekStart).length === 0}
                    title="Clear all assignments and reserves for this week"
                    className="flex items-center gap-1.5 px-3 py-2 bg-indigo-700 text-indigo-100 text-xs font-medium hover:bg-red-600 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {isResetting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    Reset
                  </button>
                </div>

                {/* ── Group 4: Data Safety ── */}
                <div className="flex justify-center items-center rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden divide-x divide-gray-200">
                  <button
                    onClick={handleBackupData}
                    disabled={isBackingUp}
                    title="Create a backup snapshot"
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 disabled:opacity-50 transition-colors"
                  >
                    {isBackingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    Backup
                  </button>
                  <button
                    onClick={handleRestoreData}
                    disabled={isRestoring}
                    title="Restore from last backup"
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-600 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-50 transition-colors"
                  >
                    {isRestoring ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                    Restore
                  </button>
                </div>

              </div>
            }
          />

          <div className="mb-6 flex items-center justify-between">
            <WeekNavigator
              currentWeekStart={currentWeekStart}
              onPrevious={handlePreviousWeek}
              onNext={handleNextWeek}
            />
          </div>

          <DashboardMetrics weekStart={currentWeekStart} />

          <AiQueryBox weekStart={currentWeekStart} />

          <WeeklyScheduleGrid weekStart={currentWeekStart} />

          <DrMoModal
            open={isDrMoOpen}
            weekStart={weekDates[0]}
            autoRun={drMoAutoRun}
            intro={drMoIntro}
            onClose={(applied) => {
              setIsDrMoOpen(false);
              // after Auto Assign the schedule changed even if nothing was optimized, so always refresh then
              if (applied || drMoAutoRun) window.location.reload();
            }}
          />
        </div>

        {/* The fixed Sidebar - Desktop */}
        <div className="hidden lg:block h-full border-l border-gray-200">
          <StaffSidebar />
        </div>
      </div>

      {/* Mobile Staff Sidebar Overlay */}
      {isMobileStaffOpen && (
        <div className="lg:hidden fixed inset-0 z-[60] flex justify-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setIsMobileStaffOpen(false)} />
          <div className="relative w-[85vw] max-w-sm h-full bg-white shadow-2xl flex flex-col">
            <div className="p-3 border-b flex justify-between items-center bg-gray-50">
              <span className="font-bold text-gray-700 flex items-center gap-2">
                <Users className="w-5 h-5 text-indigo-600" />
                Available Staff
              </span>
              <button onClick={() => setIsMobileStaffOpen(false)} className="p-1.5 hover:bg-gray-200 rounded-lg transition-colors">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden [&>div]:w-full [&>div]:border-none">
               <StaffSidebar />
            </div>
          </div>
        </div>
      )}

      {/* Mobile Floating Button */}
      <button 
        className="lg:hidden fixed bottom-6 right-6 z-40 bg-indigo-600 text-white p-3.5 rounded-full shadow-lg shadow-indigo-600/30 hover:bg-indigo-700 hover:scale-105 transition-all flex items-center justify-center group"
        onClick={() => setIsMobileStaffOpen(true)}
      >
        <Users className="w-6 h-6" />
        <span className="absolute -top-10 bg-gray-900 text-white text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">Assign Staff</span>
      </button>

      {/* Renders the dragged item over everything else */}
      <DragOverlay dropAnimation={null}>
        {activeStaff ? (
          <div className="w-64 opacity-90 scale-105 shadow-xl rotate-2 transition-transform">
            <StaffItemUI staff={activeStaff} isDragging={false} />
          </div>
        ) : null}
      </DragOverlay>

      {isSwapModalOpen && (
        <AutomatedSwapSuggestionsModal
          weekDates={weekDates}
          examSessions={getSessionsByWeek(currentWeekStart)}
          onClose={() => setIsSwapModalOpen(false)}
        />
      )}

      <WeeklyBackupModal
        isOpen={isWeeklyBackupOpen}
        onClose={() => setIsWeeklyBackupOpen(false)}
        onRestoreSuccess={() => {
          window.location.reload();
        }}
      />
    </DndContext>
  );
}



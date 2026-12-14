import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Filter,
  LayoutGrid,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import axiosInstance from '../api/axiosInstance';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import EmployeeModal from '../components/EmployeeModal';
import DeleteConfirmModal from '../components/DeleteConfirmModal';
import {
  DEPARTMENTS,
  DEPARTMENT_BADGE_STYLES,
  EMPLOYEE_STATUSES,
  STATUS_BADGE_STYLES,
} from '../constants/employeeOptions';

const EMPTY_SUMMARY = {
  totalEmployees: 0,
  activeEmployees: 0,
  onLeaveEmployees: 0,
  terminatedEmployees: 0,
  departmentBreakdown: DEPARTMENTS.reduce((acc, dept) => {
    acc[dept] = 0;
    return acc;
  }, {}),
};

const formatCurrency = (amount) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);

const formatDate = (isoDate) => {
  if (!isoDate) return '—';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const getInitials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('') || 'EM';

const Dashboard = () => {
  const { user, logout } = useAuth();
  const { showSuccess, showError } = useToast();

  // Employee list & company-wide summary state
  const [employees, setEmployees] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [isLoading, setIsLoading] = useState(true);

  // Toolbar filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  // Add/Edit modal state
  const [isEmployeeModalOpen, setIsEmployeeModalOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  // Delete confirmation modal state
  const [employeeToDelete, setEmployeeToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Debounce search input to prevent excessive API calls while typing
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 250);

    return () => clearTimeout(timer);
  }, [searchTerm]);

  const fetchEmployees = useCallback(async () => {
    setIsLoading(true);

    try {
      const params = {};
      if (debouncedSearch) params.search = debouncedSearch;
      if (departmentFilter !== 'All') params.department = departmentFilter;
      if (statusFilter !== 'All') params.status = statusFilter;

      const { data } = await axiosInstance.get('/employees', { params });
      setEmployees(data.employees || []);
      setSummary(data.summary || EMPTY_SUMMARY);
    } catch (error) {
      if (error.response?.status !== 401) {
        showError(error.response?.data?.message || 'Failed to load employees.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, departmentFilter, statusFilter, showError]);

  useEffect(() => {
    fetchEmployees();
  }, [fetchEmployees]);

  const handleOpenCreateModal = () => {
    setSelectedEmployee(null);
    setIsEmployeeModalOpen(true);
  };

  const handleOpenEditModal = (employee) => {
    setSelectedEmployee(employee);
    setIsEmployeeModalOpen(true);
  };

  const handleCloseEmployeeModal = () => {
    if (isSaving) return;
    setIsEmployeeModalOpen(false);
    setSelectedEmployee(null);
  };

  const handleSaveEmployee = async (payload) => {
    setIsSaving(true);

    try {
      if (selectedEmployee?._id) {
        await axiosInstance.put(`/employees/${selectedEmployee._id}`, payload);
        showSuccess(`${payload.fullName}'s record updated successfully.`);
      } else {
        await axiosInstance.post('/employees', payload);
        showSuccess(`${payload.fullName} added to ${user?.companyName}.`);
      }

      setIsEmployeeModalOpen(false);
      setSelectedEmployee(null);
      await fetchEmployees();
    } catch (error) {
      showError(error.response?.data?.message || 'Could not save employee record.');
      throw error;
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async (employeeId) => {
    setIsDeleting(true);

    try {
      await axiosInstance.delete(`/employees/${employeeId}`);
      showSuccess(`${employeeToDelete?.fullName || 'Employee'} removed successfully.`);
      setEmployeeToDelete(null);
      await fetchEmployees();
    } catch (error) {
      showError(error.response?.data?.message || 'Failed to delete employee.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setDebouncedSearch('');
    setDepartmentFilter('All');
    setStatusFilter('All');
  };

  const hasActiveFilters =
    Boolean(searchTerm.trim()) || departmentFilter !== 'All' || statusFilter !== 'All';

  const activeRate =
    summary.totalEmployees > 0
      ? Math.round((summary.activeEmployees / summary.totalEmployees) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                  {user?.companyName || 'Company Workspace'}
                </h1>
                <span className="hidden rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-600/15 sm:inline-flex">
                  HR Portal
                </span>
              </div>
              <p className="text-xs text-slate-500">Multi-Tenant Employee Directory</p>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-800">{user?.name}</p>
              <p className="text-xs text-slate-500">{user?.email}</p>
            </div>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-2xs transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
        {/* Summary Cards */}
        <section className="mb-7 grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Card 1: Total Employees */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Total Employees
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <Users className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              {summary.totalEmployees}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Registered in <span className="font-medium text-slate-700">{user?.companyName}</span>
            </p>
          </div>

          {/* Card 2: Active Employees */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Active Employees
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <UserCheck className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2.5">
              <p className="text-3xl font-bold tracking-tight text-slate-900">
                {summary.activeEmployees}
              </p>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                {activeRate}% active
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {summary.onLeaveEmployees} on leave · {summary.terminatedEmployees} terminated
            </p>
          </div>

          {/* Card 3: Department Breakdown */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Department Breakdown
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
                <LayoutGrid className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
              {DEPARTMENTS.map((dept) => (
                <div key={dept} className="flex items-center justify-between text-xs">
                  <span className="truncate text-slate-600">{dept}</span>
                  <span className="font-semibold text-slate-900">
                    {summary.departmentBreakdown?.[dept] ?? 0}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Toolbar & Table Container */}
        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              {/* Real-time Search */}
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Search by name or ID (EMP-101)..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-8 pl-10 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Department Filter */}
              <div className="relative">
                <Filter className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <select
                  aria-label="Filter by department"
                  value={departmentFilter}
                  onChange={(event) => setDepartmentFilter(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-8 pl-9 text-sm text-slate-700 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 sm:w-auto"
                >
                  <option value="All">All Departments</option>
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>

              {/* Status Filter */}
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 sm:w-auto"
              >
                <option value="All">All Statuses</option>
                {EMPLOYEE_STATUSES.map((statusOption) => (
                  <option key={statusOption} value={statusOption}>
                    {statusOption}
                  </option>
                ))}
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Reset
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              <span>Add Employee</span>
            </button>
          </div>

          {/* Employee Data Table */}
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
              <p className="mt-3 text-sm font-medium text-slate-500">
                Loading {user?.companyName} employees...
              </p>
            </div>
          ) : employees.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Users className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                {hasActiveFilters ? 'No matching employees found' : 'No employees added yet'}
              </h3>
              <p className="mt-1 max-w-sm text-sm text-slate-500">
                {hasActiveFilters
                  ? 'Try adjusting your search query or clearing the active department/status filters.'
                  : `Start building the directory for ${user?.companyName} by adding your first employee.`}
              </p>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Clear Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenCreateModal}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add First Employee</span>
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-6 py-3.5">Employee ID</th>
                    <th className="px-6 py-3.5">Name</th>
                    <th className="px-6 py-3.5">Email</th>
                    <th className="px-6 py-3.5">Department</th>
                    <th className="px-6 py-3.5">Designation</th>
                    <th className="px-6 py-3.5">Salary</th>
                    <th className="px-6 py-3.5">Joined</th>
                    <th className="px-6 py-3.5">Status</th>
                    <th className="px-6 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {employees.map((employee) => (
                    <tr
                      key={employee._id}
                      className="transition hover:bg-slate-50/80"
                    >
                      <td className="whitespace-nowrap px-6 py-4 font-mono text-xs font-semibold text-slate-700">
                        {employee.employeeId}
                      </td>

                      <td className="whitespace-nowrap px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                            {getInitials(employee.fullName)}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">{employee.fullName}</p>
                            <p className="text-xs text-slate-500">{employee.phone}</p>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                        {employee.email}
                      </td>

                      <td className="whitespace-nowrap px-6 py-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                            DEPARTMENT_BADGE_STYLES[employee.department] ||
                            'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {employee.department}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-6 py-4 text-slate-700">
                        {employee.designation}
                      </td>

                      <td className="whitespace-nowrap px-6 py-4 font-medium text-slate-800">
                        {formatCurrency(employee.salary)}
                      </td>

                      <td className="whitespace-nowrap px-6 py-4 text-slate-500">
                        {formatDate(employee.dateOfJoining)}
                      </td>

                      <td className="whitespace-nowrap px-6 py-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                            STATUS_BADGE_STYLES[employee.status] ||
                            'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {employee.status}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(employee)}
                            title="Edit employee"
                            aria-label={`Edit ${employee.fullName}`}
                            className="rounded-lg p-2 text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-600"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setEmployeeToDelete(employee)}
                            title="Delete employee"
                            aria-label={`Delete ${employee.fullName}`}
                            className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {/* Reusable Add / Edit Modal */}
      <EmployeeModal
        isOpen={isEmployeeModalOpen}
        onClose={handleCloseEmployeeModal}
        onSubmit={handleSaveEmployee}
        initialData={selectedEmployee}
        isSubmitting={isSaving}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        employee={employeeToDelete}
        isOpen={Boolean(employeeToDelete)}
        isDeleting={isDeleting}
        onClose={() => !isDeleting && setEmployeeToDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};

export default Dashboard;

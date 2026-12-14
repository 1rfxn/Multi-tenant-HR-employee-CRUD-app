import express from 'express';
import mongoose from 'mongoose';
import Employee, { DEPARTMENTS, EMPLOYEE_STATUSES } from '../models/Employee.js';
import { verifyToken } from '../middleware/authMiddleware.js';

const router = express.Router();

// Enforce authentication and tenant extraction on every employee endpoint
router.use(verifyToken);

/**
 * Escapes regex special characters to prevent malformed patterns or ReDoS.
 * @param {string} value
 */
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Extracts only permitted employee fields from request body.
 * Explicitly excludes hrId so clients can never spoof tenant ownership.
 * @param {Record<string, unknown>} body
 */
const pickEmployeeFields = (body) => ({
  employeeId: typeof body.employeeId === 'string' ? body.employeeId.trim() : body.employeeId,
  fullName: typeof body.fullName === 'string' ? body.fullName.trim() : body.fullName,
  email: typeof body.email === 'string' ? body.email.trim().toLowerCase() : body.email,
  phone: typeof body.phone === 'string' ? body.phone.trim() : body.phone,
  department: body.department,
  designation: typeof body.designation === 'string' ? body.designation.trim() : body.designation,
  salary: body.salary !== undefined && body.salary !== '' ? Number(body.salary) : undefined,
  dateOfJoining: body.dateOfJoining,
  status: body.status || 'Active',
});

/**
 * Translates common Mongoose write errors into clean HTTP responses.
 * @param {import('express').Response} res
 * @param {unknown} error
 */
const handleEmployeeWriteError = (res, error) => {
  if (error?.code === 11000) {
    return res.status(409).json({
      message: 'An employee with this Employee ID already exists in your company.',
    });
  }

  if (error?.name === 'ValidationError') {
    const firstMessage = Object.values(error.errors)[0]?.message || 'Validation failed.';
    return res.status(400).json({ message: firstMessage });
  }

  if (error?.name === 'CastError') {
    return res.status(400).json({
      message: `Invalid value provided for field "${error.path}".`,
    });
  }

  return null;
};

/**
 * Computes company-wide employee summary counts and department breakdown
 * strictly for the authenticated HR tenant.
 * @param {string} hrId
 */
const getCompanySummary = async (hrId) => {
  const tenantObjectId = new mongoose.Types.ObjectId(hrId);

  const [stats] = await Employee.aggregate([
    { $match: { hrId: tenantObjectId } },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              totalEmployees: { $sum: 1 },
              activeEmployees: {
                $sum: { $cond: [{ $eq: ['$status', 'Active'] }, 1, 0] },
              },
              onLeaveEmployees: {
                $sum: { $cond: [{ $eq: ['$status', 'On Leave'] }, 1, 0] },
              },
              terminatedEmployees: {
                $sum: { $cond: [{ $eq: ['$status', 'Terminated'] }, 1, 0] },
              },
            },
          },
        ],
        departments: [
          {
            $group: {
              _id: '$department',
              count: { $sum: 1 },
            },
          },
        ],
      },
    },
  ]);

  const totals = stats?.totals?.[0] || {
    totalEmployees: 0,
    activeEmployees: 0,
    onLeaveEmployees: 0,
    terminatedEmployees: 0,
  };

  const departmentBreakdown = DEPARTMENTS.reduce((acc, dept) => {
    acc[dept] = 0;
    return acc;
  }, {});

  for (const entry of stats?.departments || []) {
    if (entry._id) {
      departmentBreakdown[entry._id] = entry.count;
    }
  }

  return {
    totalEmployees: totals.totalEmployees,
    activeEmployees: totals.activeEmployees,
    onLeaveEmployees: totals.onLeaveEmployees,
    terminatedEmployees: totals.terminatedEmployees,
    departmentBreakdown,
  };
};

/**
 * @route   GET /api/employees
 * @desc    Fetch all employees belonging to the logged-in HR's company
 *          Supports query params: search (name/employeeId), department, status
 * @access  Private
 */
router.get('/', async (req, res, next) => {
  try {
    const { search, department, status } = req.query;

    // Every query starts with mandatory tenant isolation
    const filter = {
      hrId: req.user.hrId,
    };

    if (typeof search === 'string' && search.trim()) {
      const safePattern = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ fullName: safePattern }, { employeeId: safePattern }];
    }

    if (typeof department === 'string' && department.trim() && department !== 'All') {
      if (!DEPARTMENTS.includes(department)) {
        return res.status(400).json({ message: 'Invalid department filter.' });
      }
      filter.department = department;
    }

    if (typeof status === 'string' && status.trim() && status !== 'All') {
      if (!EMPLOYEE_STATUSES.includes(status)) {
        return res.status(400).json({ message: 'Invalid status filter.' });
      }
      filter.status = status;
    }

    const [employees, summary] = await Promise.all([
      Employee.find(filter).sort({ createdAt: -1 }),
      getCompanySummary(req.user.hrId),
    ]);

    return res.status(200).json({
      count: employees.length,
      employees,
      summary,
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/employees
 * @desc    Create a new employee linked strictly to the logged-in HR tenant
 * @access  Private
 */
router.post('/', async (req, res, next) => {
  try {
    const payload = pickEmployeeFields(req.body);

    const employee = await Employee.create({
      ...payload,
      hrId: req.user.hrId,
    });

    return res.status(201).json({
      message: 'Employee added successfully.',
      employee,
    });
  } catch (error) {
    const handled = handleEmployeeWriteError(res, error);
    if (handled) return handled;
    return next(error);
  }
});

/**
 * @route   PUT /api/employees/:id
 * @desc    Update an employee belonging strictly to the logged-in HR tenant
 * @access  Private
 */
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID format.' });
    }

    const payload = pickEmployeeFields(req.body);

    // Atomic ownership check at DB query level prevents cross-company modification
    const updatedEmployee = await Employee.findOneAndUpdate(
      { _id: id, hrId: req.user.hrId },
      { $set: payload },
      { new: true, runValidators: true }
    );

    if (!updatedEmployee) {
      return res.status(404).json({
        message: 'Employee not found or you do not have permission to update this record.',
      });
    }

    return res.status(200).json({
      message: 'Employee updated successfully.',
      employee: updatedEmployee,
    });
  } catch (error) {
    const handled = handleEmployeeWriteError(res, error);
    if (handled) return handled;
    return next(error);
  }
});

/**
 * @route   DELETE /api/employees/:id
 * @desc    Delete an employee belonging strictly to the logged-in HR tenant
 * @access  Private
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID format.' });
    }

    // Atomic ownership check at DB query level prevents cross-company deletion
    const deletedEmployee = await Employee.findOneAndDelete({
      _id: id,
      hrId: req.user.hrId,
    });

    if (!deletedEmployee) {
      return res.status(404).json({
        message: 'Employee not found or you do not have permission to delete this record.',
      });
    }

    return res.status(200).json({
      message: 'Employee deleted successfully.',
      deletedId: deletedEmployee._id,
    });
  } catch (error) {
    return next(error);
  }
});

export default router;

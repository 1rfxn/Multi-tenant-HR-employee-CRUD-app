import mongoose from 'mongoose';

export const DEPARTMENTS = [
  'Engineering',
  'HR',
  'Sales',
  'Marketing',
  'Finance',
  'Operations',
];

export const EMPLOYEE_STATUSES = ['Active', 'On Leave', 'Terminated'];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const employeeSchema = new mongoose.Schema(
  {
    // Tenant boundary key: every employee belongs strictly to one HR company account
    hrId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HRUser',
      required: [true, 'HR tenant reference (hrId) is required'],
      index: true,
    },

    employeeId: {
      type: String,
      required: [true, 'Employee ID is required'],
      trim: true,
      maxlength: [40, 'Employee ID cannot exceed 40 characters'],
    },

    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters'],
      maxlength: [120, 'Full name cannot exceed 120 characters'],
    },

    email: {
      type: String,
      required: [true, 'Work email is required'],
      trim: true,
      lowercase: true,
      match: [EMAIL_REGEX, 'Please provide a valid email address'],
    },

    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      minlength: [7, 'Phone number must be at least 7 characters'],
      maxlength: [25, 'Phone number cannot exceed 25 characters'],
    },

    department: {
      type: String,
      required: [true, 'Department is required'],
      enum: {
        values: DEPARTMENTS,
        message: `Department must be one of: ${DEPARTMENTS.join(', ')}`,
      },
    },

    designation: {
      type: String,
      required: [true, 'Designation is required'],
      trim: true,
      maxlength: [100, 'Designation cannot exceed 100 characters'],
    },

    salary: {
      type: Number,
      required: [true, 'Salary is required'],
      min: [0, 'Salary cannot be negative'],
    },

    dateOfJoining: {
      type: Date,
      required: [true, 'Date of joining is required'],
    },

    status: {
      type: String,
      enum: {
        values: EMPLOYEE_STATUSES,
        message: `Status must be one of: ${EMPLOYEE_STATUSES.join(', ')}`,
      },
      default: 'Active',
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Enforce employeeId uniqueness per company (multi-tenant isolation), not globally
employeeSchema.index({ hrId: 1, employeeId: 1 }, { unique: true });

// Speeds up company-scoped dashboard filtering by department and status
employeeSchema.index({ hrId: 1, department: 1, status: 1 });

const Employee = mongoose.model('Employee', employeeSchema);

export default Employee;

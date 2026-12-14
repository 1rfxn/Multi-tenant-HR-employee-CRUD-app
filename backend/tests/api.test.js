import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../server.js';
import HRUser from '../models/HRUser.js';
import Employee from '../models/Employee.js';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/employee_crud_mern_test';

let server;
let baseUrl;

const request = async (path, { method = 'GET', token, body } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json();
  return { status: res.status, data };
};

describe('Multi-Tenant Employee Management API', () => {
  let companyAToken;
  let companyAId;
  let companyBToken;
  let companyBId;
  let companyAEmployeeMongoId;

  before(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await mongoose.connection.dropDatabase();
    await Promise.all([HRUser.syncIndexes(), Employee.syncIndexes()]);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api`;
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('GET /api/health returns 200 ok', async () => {
    const { status, data } = await request('/health');
    assert.equal(status, 200);
    assert.equal(data.status, 'ok');
  });

  it('registers Company A HR and embeds hrId + companyName in JWT', async () => {
    const { status, data } = await request('/auth/register', {
      method: 'POST',
      body: {
        name: 'Alice HR',
        email: 'alice@acme.com',
        password: 'password123',
        companyName: 'Acme Corp',
      },
    });

    assert.equal(status, 201);
    assert.ok(data.token);
    assert.equal(data.user.companyName, 'Acme Corp');

    const decoded = jwt.verify(data.token, process.env.JWT_SECRET);
    assert.equal(decoded.companyName, 'Acme Corp');
    assert.equal(decoded.hrId, String(data.user.hrId));

    companyAToken = data.token;
    companyAId = String(data.user.hrId);
  });

  it('rejects duplicate companyName (case-insensitive) and duplicate email', async () => {
    const dupCompany = await request('/auth/register', {
      method: 'POST',
      body: {
        name: 'Other HR',
        email: 'other@acme.com',
        password: 'password123',
        companyName: 'acme corp',
      },
    });
    assert.equal(dupCompany.status, 409);

    const dupEmail = await request('/auth/register', {
      method: 'POST',
      body: {
        name: 'Alice Clone',
        email: 'alice@acme.com',
        password: 'password123',
        companyName: 'Unique Org',
      },
    });
    assert.equal(dupEmail.status, 409);
  });

  it('logs in Company A HR and rejects wrong password', async () => {
    const badLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'alice@acme.com', password: 'wrongpassword' },
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'alice@acme.com', password: 'password123' },
    });
    assert.equal(goodLogin.status, 200);
    assert.ok(goodLogin.data.token);
  });

  it('blocks unauthenticated access to /api/employees', async () => {
    const { status } = await request('/employees');
    assert.equal(status, 401);
  });

  it('creates employees for Company A and ignores spoofed hrId in request body', async () => {
    const fakeHrId = new mongoose.Types.ObjectId().toString();

    const emp1 = await request('/employees', {
      method: 'POST',
      token: companyAToken,
      body: {
        hrId: fakeHrId,
        employeeId: 'EMP-101',
        fullName: 'John Carter',
        email: 'john@acme.com',
        phone: '555-0101',
        department: 'Engineering',
        designation: 'Backend Engineer',
        salary: 110000,
        dateOfJoining: '2025-01-15',
        status: 'Active',
      },
    });

    assert.equal(emp1.status, 201);
    assert.equal(emp1.data.employee.hrId, companyAId);
    companyAEmployeeMongoId = emp1.data.employee._id;

    const emp2 = await request('/employees', {
      method: 'POST',
      token: companyAToken,
      body: {
        employeeId: 'EMP-102',
        fullName: 'Maya Lin',
        email: 'maya@acme.com',
        phone: '555-0102',
        department: 'HR',
        designation: 'People Partner',
        salary: 85000,
        dateOfJoining: '2025-02-01',
        status: 'On Leave',
      },
    });
    assert.equal(emp2.status, 201);

    // Duplicate employeeId within the same company must fail with 409
    const dupEmp = await request('/employees', {
      method: 'POST',
      token: companyAToken,
      body: {
        employeeId: 'EMP-101',
        fullName: 'Duplicate ID',
        email: 'dup@acme.com',
        phone: '555-0103',
        department: 'Sales',
        designation: 'AE',
        salary: 70000,
        dateOfJoining: '2025-03-01',
      },
    });
    assert.equal(dupEmp.status, 409);
  });

  it('allows Company B to register and reuse EMP-101 with strict tenant isolation', async () => {
    const regB = await request('/auth/register', {
      method: 'POST',
      body: {
        name: 'Bob HR',
        email: 'bob@betalabs.io',
        password: 'password123',
        companyName: 'Beta Labs',
      },
    });

    assert.equal(regB.status, 201);
    companyBToken = regB.data.token;
    companyBId = String(regB.data.user.hrId);

    const empB = await request('/employees', {
      method: 'POST',
      token: companyBToken,
      body: {
        employeeId: 'EMP-101',
        fullName: 'Elena Vance',
        email: 'elena@betalabs.io',
        phone: '555-0201',
        department: 'Finance',
        designation: 'Controller',
        salary: 120000,
        dateOfJoining: '2025-02-10',
        status: 'Active',
      },
    });
    assert.equal(empB.status, 201);
    assert.equal(empB.data.employee.hrId, companyBId);

    // Company A sees only its 2 employees
    const listA = await request('/employees', { token: companyAToken });
    assert.equal(listA.status, 200);
    assert.equal(listA.data.employees.length, 2);
    assert.equal(listA.data.summary.totalEmployees, 2);
    assert.equal(listA.data.summary.activeEmployees, 1);

    // Company B sees only its 1 employee
    const listB = await request('/employees', { token: companyBToken });
    assert.equal(listB.status, 200);
    assert.equal(listB.data.employees.length, 1);
    assert.equal(listB.data.employees[0].fullName, 'Elena Vance');
    assert.equal(listB.data.summary.totalEmployees, 1);
  });

  it('supports search and department/status filtering scoped to company', async () => {
    const filtered = await request(
      '/employees?search=EMP-101&department=Engineering&status=Active',
      { token: companyAToken }
    );
    assert.equal(filtered.status, 200);
    assert.equal(filtered.data.employees.length, 1);
    assert.equal(filtered.data.employees[0].fullName, 'John Carter');
    // Summary remains company-wide (2 total) even when table is filtered
    assert.equal(filtered.data.summary.totalEmployees, 2);
  });

  it('prevents Company B from updating or deleting Company A employees (IDOR protection)', async () => {
    const crossUpdate = await request(`/employees/${companyAEmployeeMongoId}`, {
      method: 'PUT',
      token: companyBToken,
      body: {
        employeeId: 'EMP-101',
        fullName: 'Hacked Name',
        email: 'john@acme.com',
        phone: '555-0101',
        department: 'Engineering',
        designation: 'Backend Engineer',
        salary: 1,
        dateOfJoining: '2025-01-15',
        status: 'Terminated',
      },
    });
    assert.equal(crossUpdate.status, 404);

    const crossDelete = await request(`/employees/${companyAEmployeeMongoId}`, {
      method: 'DELETE',
      token: companyBToken,
    });
    assert.equal(crossDelete.status, 404);
  });

  it('allows Company A to update and delete its own employee', async () => {
    const validUpdate = await request(`/employees/${companyAEmployeeMongoId}`, {
      method: 'PUT',
      token: companyAToken,
      body: {
        employeeId: 'EMP-101',
        fullName: 'John Carter',
        email: 'john@acme.com',
        phone: '555-0101',
        department: 'Engineering',
        designation: 'Staff Backend Engineer',
        salary: 135000,
        dateOfJoining: '2025-01-15',
        status: 'Active',
      },
    });
    assert.equal(validUpdate.status, 200);
    assert.equal(validUpdate.data.employee.designation, 'Staff Backend Engineer');
    assert.equal(validUpdate.data.employee.salary, 135000);

    const validDelete = await request(`/employees/${companyAEmployeeMongoId}`, {
      method: 'DELETE',
      token: companyAToken,
    });
    assert.equal(validDelete.status, 200);

    const listAfterDelete = await request('/employees', { token: companyAToken });
    assert.equal(listAfterDelete.data.employees.length, 1);
  });
});

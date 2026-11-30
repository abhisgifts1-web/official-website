/**
 * Automated Security & Functionality Verification Suite
 * Tests RBAC, Rate Limiting, Input Sanitization, Route Protection, and Auth Gates.
 */
const { hasPermission, checkPermission } = require('../lib/security/rbac');
const { escapeRegex, sanitizeFilename } = require('../lib/security/sanitize');
const { checkRateLimit, clearRateLimit } = require('../lib/security/rateLimit');

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    passedTests++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
  }
}

console.log('\n--- 1. Testing Input Sanitization & Regex Injection Guard ---');
const dangerousRegexInput = 'customer+name.*[a-z]?^$()|{}';
const escaped = escapeRegex(dangerousRegexInput);
assert(!escaped.includes('+') || escaped.includes('\\+'), 'Escapes + quantifier');
assert(!escaped.includes('.*') || escaped.includes('\\.\\*'), 'Escapes wildcard .* sequence');
assert(!escaped.includes('[a-z]') || escaped.includes('\\[a-z\\]'), 'Escapes character classes');

const traversalPath = '../../../../etc/passwd';
const safeName = sanitizeFilename(traversalPath);
assert(!safeName.includes('..') && !safeName.includes('/'), 'Directory traversal stripped from filename: ' + safeName);

console.log('\n--- 2. Testing Rate Limiting (Sliding Window & Brute Force Defense) ---');
const testKey = 'test_ip_192.168.1.100';
clearRateLimit(testKey);

// Should allow first 5 attempts
let allFirstAllowed = true;
for (let i = 0; i < 5; i++) {
  const res = checkRateLimit({ key: testKey, limit: 5, windowMs: 15 * 60 * 1000 });
  if (!res.allowed) allFirstAllowed = false;
}
assert(allFirstAllowed, 'Allows up to 5 attempts within rate limit window');

// 6th attempt must be blocked
const sixth = checkRateLimit({ key: testKey, limit: 5, windowMs: 15 * 60 * 1000 });
assert(!sixth.allowed && sixth.remaining === 0, 'Blocks 6th attempt with HTTP 429 semantics (allowed=false)');

clearRateLimit(testKey);
const afterClear = checkRateLimit({ key: testKey, limit: 5, windowMs: 15 * 60 * 1000 });
assert(afterClear.allowed, 'Clears rate limit record upon successful authentication');

console.log('\n--- 3. Testing Role-Based Access Control (RBAC Matrix) ---');
const superAdminUser = { id: 'admin-1', email: 'admin@abhigifts.com', name: 'Super Admin', role: 'superadmin' };
const adminUser = { id: 'admin-2', email: 'staff1@abhigifts.com', name: 'Store Admin', role: 'admin' };
const managerUser = { id: 'manager-1', email: 'manager@abhigifts.com', name: 'Staff Manager', role: 'manager' };

// Superadmin permissions
assert(hasPermission(superAdminUser, 'system_reset'), 'Superadmin has system_reset permission');
assert(hasPermission(superAdminUser, 'manage_team'), 'Superadmin has manage_team permission');
assert(hasPermission(superAdminUser, 'manage_products'), 'Superadmin has manage_products permission');

// Admin permissions
assert(!hasPermission(adminUser, 'system_reset'), 'Admin is DENIED system_reset permission');
assert(!hasPermission(adminUser, 'manage_team'), 'Admin is DENIED manage_team permission');
assert(hasPermission(adminUser, 'manage_products'), 'Admin has manage_products permission');
assert(hasPermission(adminUser, 'delete_orders'), 'Admin has delete_orders permission');

// Manager (Staff) permissions
assert(!hasPermission(managerUser, 'system_reset'), 'Manager is DENIED system_reset permission');
assert(!hasPermission(managerUser, 'manage_products'), 'Manager is DENIED manage_products permission');
assert(!hasPermission(managerUser, 'delete_orders'), 'Manager is DENIED delete_orders permission');
assert(!hasPermission(managerUser, 'manage_settings'), 'Manager is DENIED manage_settings permission');
assert(!hasPermission(managerUser, 'manage_coupons'), 'Manager is DENIED manage_coupons permission');
assert(hasPermission(managerUser, 'manage_orders'), 'Manager is GRANTED manage_orders (fulfillment status/tracking update)');
assert(hasPermission(managerUser, 'view_customers'), 'Manager is GRANTED view_customers (dispatch destination access)');

const checkResult = checkPermission(managerUser, 'delete_orders');
assert(!checkResult.authorized && checkResult.status === 403, 'checkPermission returns HTTP 403 for unauthorized role action');

console.log('\n--- 4. Checking Data Integrity & Production State ---');
const fs = require('fs');
const persistedOrders = JSON.parse(fs.readFileSync('lib/data/persistedOrders.json', 'utf8'));
assert(Array.isArray(persistedOrders) && persistedOrders.length > 0, `Preserved existing customer orders (${persistedOrders.length} orders present)`);
const hasRealOrder = persistedOrders.some(o => o.id === 'AG-2026-13301');
assert(hasRealOrder, 'Real customer order AG-2026-13301 is safe and preserved in database');

const persistedProducts = JSON.parse(fs.readFileSync('lib/data/persistedProducts.json', 'utf8'));
assert(Array.isArray(persistedProducts) && persistedProducts.length > 0, `Catalog preserved (${persistedProducts.length} artworks available)`);

console.log(`\n=================================================`);
console.log(`TEST SUMMARY: ${passedTests}/${totalTests} Tests Passed (${Math.round((passedTests/totalTests)*100)}%)`);
console.log(`=================================================\n`);

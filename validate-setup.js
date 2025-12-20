#!/usr/bin/env node

/**
 * Setup Validation Script
 * Validates that all requirements are met before running the service
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { execSync } = require('child_process');

// Colors for output
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m'
};

const { reset, green, red, yellow, blue } = colors;

let passed = 0;
let failed = 0;
let warnings = 0;

/**
 * Test result logging
 */
function pass(message) {
  console.log(`${green}✅ ${message}${reset}`);
  passed++;
}

function fail(message, hint = '') {
  console.log(`${red}❌ ${message}${reset}`);
  if (hint) console.log(`   ${yellow}💡 ${hint}${reset}`);
  failed++;
}

function warn(message, hint = '') {
  console.log(`${yellow}⚠️  ${message}${reset}`);
  if (hint) console.log(`   ${yellow}💡 ${hint}${reset}`);
  warnings++;
}

function info(message) {
  console.log(`${blue}ℹ️  ${message}${reset}`);
}

function header(title) {
  console.log(`\n${blue}━━━ ${title} ━━━${reset}`);
}

/**
 * Check Node.js version
 */
function checkNodeVersion() {
  header('Node.js Version');
  const version = process.version;
  const major = parseInt(version.split('.')[0].substring(1));

  if (major >= 18) {
    pass(`Node.js ${version} (required: >=18)`);
  } else {
    fail(`Node.js ${version} is too old`, 'Upgrade to Node.js 18 or higher');
  }
}

/**
 * Check if dependencies are installed
 */
function checkDependencies() {
  header('Dependencies');

  if (fs.existsSync('node_modules')) {
    pass('node_modules found');
  } else {
    fail('node_modules not found', 'Run: npm install');
  }

  // Check for key packages
  const requiredPackages = [
    '@anthropic-ai/sdk',
    'express',
    'bull',
    'helmet',
    'express-rate-limit',
    'typescript'
  ];

  for (const pkg of requiredPackages) {
    const pkgPath = path.join('node_modules', pkg);
    if (fs.existsSync(pkgPath)) {
      pass(`${pkg} installed`);
    } else {
      fail(`${pkg} not found`, 'Run: npm install');
    }
  }
}

/**
 * Check TypeScript build
 */
function checkTypeScriptBuild() {
  header('TypeScript Build');

  if (fs.existsSync('tsconfig.json')) {
    pass('tsconfig.json found');
  } else {
    fail('tsconfig.json not found');
  }

  if (fs.existsSync('dist')) {
    pass('dist/ directory exists');

    // Check key files exist
    const distFiles = [
      'dist/index.js',
      'dist/constants.js',
      'dist/types/index.js'
    ];

    for (const file of distFiles) {
      if (fs.existsSync(file)) {
        pass(`${file} exists`);
      } else {
        fail(`${file} not found`, 'Run: npm run build');
      }
    }
  } else {
    fail('dist/ not found', 'Run: npm run build');
  }
}

/**
 * Check environment variables
 */
function checkEnvironmentVariables() {
  header('Environment Variables');

  const required = [
    'BITBUCKET_WORKSPACE',
    'BITBUCKET_USERNAME',
    'BITBUCKET_TOKEN',
    'ANTHROPIC_API_KEY'
  ];

  const requiredInProduction = [
    'WEBHOOK_SECRET',
    'MANUAL_REVIEW_API_KEY'
  ];

  const optional = [
    'PORT',
    'NODE_ENV',
    'REDIS_HOST',
    'REDIS_PORT',
    'TRUST_PROXY',
    'QUEUE_CONCURRENCY',
    'LOG_LEVEL'
  ];

  // Check .env file exists
  if (fs.existsSync('.env')) {
    pass('.env file exists');
  } else {
    fail('.env file not found', 'Copy .env.example to .env');
    return;
  }

  // Check required variables
  for (const varName of required) {
    if (process.env[varName]) {
      pass(`${varName} is set`);
    } else {
      fail(`${varName} is missing`, `Add ${varName} to .env`);
    }
  }

  // Check production-required variables
  const isProduction = process.env.NODE_ENV === 'production';
  for (const varName of requiredInProduction) {
    if (process.env[varName]) {
      pass(`${varName} is set`);
    } else if (isProduction) {
      fail(`${varName} is required in production`, `Add ${varName} to .env`);
    } else {
      warn(`${varName} not set (required in production)`, 'Generate with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
    }
  }

  // Check optional variables
  for (const varName of optional) {
    if (process.env[varName]) {
      pass(`${varName} is set`);
    } else {
      info(`${varName} not set (using default)`);
    }
  }
}

/**
 * Check Redis connection
 */
async function checkRedis() {
  header('Redis');

  try {
    // Check if Redis container is running
    const output = execSync('docker-compose ps', { encoding: 'utf-8' });

    if (output.includes('Up') || output.includes('running')) {
      pass('Redis container is running');
    } else {
      fail('Redis container is not running', 'Run: docker-compose up -d');
      return;
    }
  } catch (error) {
    warn('Could not check Redis via docker-compose', 'Make sure Docker is running or Redis is available');
  }

  // Try to connect to Redis via Bull
  try {
    const Queue = require('bull');
    const testQueue = new Queue('test-connection', {
      redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
        maxRetriesPerRequest: 1
      }
    });

    // Test connection by checking if queue is ready
    await new Promise((resolve, reject) => {
      testQueue.client.on('ready', () => {
        resolve();
      });
      testQueue.client.on('error', (err) => {
        reject(err);
      });
      // Timeout after 5 seconds
      setTimeout(() => reject(new Error('Connection timeout')), 5000);
    });

    await testQueue.close();
    pass('Redis connection successful');
  } catch (error) {
    fail('Cannot connect to Redis', error.message);
  }
}

/**
 * Check Bitbucket credentials
 */
async function checkBitbucketCredentials() {
  header('Bitbucket Credentials');

  if (!process.env.BITBUCKET_USERNAME || !process.env.BITBUCKET_TOKEN) {
    fail('Bitbucket credentials not configured');
    return;
  }

  try {
    const response = await axios.get('https://api.bitbucket.org/2.0/user', {
      auth: {
        username: process.env.BITBUCKET_USERNAME,
        password: process.env.BITBUCKET_TOKEN
      },
      timeout: 10000
    });

    pass(`Bitbucket authenticated as: ${response.data.display_name || response.data.username}`);
    pass(`Workspace: ${process.env.BITBUCKET_WORKSPACE}`);
  } catch (error) {
    if (error.response?.status === 401) {
      fail('Bitbucket authentication failed', 'Check BITBUCKET_USERNAME and BITBUCKET_TOKEN');
    } else {
      fail('Bitbucket API error', error.message);
    }
  }
}

/**
 * Check Anthropic API key
 */
async function checkAnthropicCredentials() {
  header('Anthropic API');

  if (!process.env.ANTHROPIC_API_KEY) {
    fail('Anthropic API key not configured');
    return;
  }

  if (!process.env.ANTHROPIC_API_KEY.startsWith('sk-ant-')) {
    warn('API key format looks unusual', 'Should start with sk-ant-');
  }

  try {
    const Anthropic = require('@anthropic-ai/sdk');
    const client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY
    });

    // Test with a minimal request
    await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
      max_tokens: 10,
      messages: [{ role: 'user', content: 'Hi' }]
    });

    pass('Anthropic API key is valid');
    pass(`Model: ${process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514'}`);
  } catch (error) {
    if (error.status === 401) {
      fail('Anthropic API key is invalid', 'Check ANTHROPIC_API_KEY in .env');
    } else if (error.status === 429) {
      warn('Anthropic rate limit hit', 'API key is valid but rate limited');
    } else {
      fail('Anthropic API error', error.message);
    }
  }
}

/**
 * Check configuration files
 */
function checkConfigFiles() {
  header('Configuration Files');

  const files = [
    'config/review-instructions.md',
    'config/review-checklist.json',
    'config/context-settings.json',
    'biome.json'
  ];

  for (const file of files) {
    if (fs.existsSync(file)) {
      pass(`${file} exists`);

      // Validate JSON files
      if (file.endsWith('.json')) {
        try {
          const content = fs.readFileSync(file, 'utf-8');
          JSON.parse(content);
          pass(`${file} is valid JSON`);
        } catch (error) {
          fail(`${file} has invalid JSON`, error.message);
        }
      }
    } else {
      fail(`${file} not found`);
    }
  }
}

/**
 * Check directory structure
 */
function checkDirectoryStructure() {
  header('Directory Structure');

  const srcDirs = [
    'src/services',
    'src/webhooks',
    'src/utils',
    'src/workers',
    'src/types'
  ];

  const otherDirs = [
    'config',
    'logs'
  ];

  for (const dir of srcDirs) {
    if (fs.existsSync(dir)) {
      pass(`${dir}/ exists`);
    } else {
      fail(`${dir}/ not found`);
    }
  }

  for (const dir of otherDirs) {
    if (fs.existsSync(dir)) {
      pass(`${dir}/ exists`);
    } else {
      warn(`${dir}/ not found`, `Creating ${dir}/`);
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

/**
 * Check port availability
 */
function checkPortAvailability() {
  header('Port Availability');

  const port = process.env.PORT || 3000;

  try {
    execSync(`lsof -i :${port}`, { encoding: 'utf-8' });
    warn(`Port ${port} is already in use`, 'Service might already be running, or change PORT in .env');
  } catch (error) {
    pass(`Port ${port} is available`);
  }
}

/**
 * Display summary
 */
function displaySummary() {
  console.log(`\n${'='.repeat(50)}`);
  console.log(`${blue}Validation Summary${reset}`);
  console.log(`${'='.repeat(50)}`);
  console.log(`${green}✅ Passed: ${passed}${reset}`);
  if (warnings > 0) {
    console.log(`${yellow}⚠️  Warnings: ${warnings}${reset}`);
  }
  if (failed > 0) {
    console.log(`${red}❌ Failed: ${failed}${reset}`);
  }
  console.log(`${'='.repeat(50)}\n`);

  if (failed === 0) {
    console.log(`${green}🎉 All checks passed! You're ready to start the service.${reset}`);
    console.log(`\nTo start:`);
    console.log(`  ${blue}npm run build${reset}   # Build TypeScript`);
    console.log(`  ${blue}npm start${reset}       # Start server`);
    console.log(`  ${blue}npm run worker${reset}  # Start worker (another terminal)\n`);
  } else {
    console.log(`${red}⚠️  Some checks failed. Please fix the issues above.${reset}\n`);
    process.exit(1);
  }
}

/**
 * Main validation function
 */
async function validate() {
  console.log(`${blue}╔═══════════════════════════════════════════════╗${reset}`);
  console.log(`${blue}║   🤖 PR Review System - Setup Validation      ║${reset}`);
  console.log(`${blue}║              v2.0 (TypeScript)                ║${reset}`);
  console.log(`${blue}╚═══════════════════════════════════════════════╝${reset}`);

  checkNodeVersion();
  checkDependencies();
  checkTypeScriptBuild();
  checkEnvironmentVariables();
  checkDirectoryStructure();
  checkConfigFiles();
  await checkRedis();
  await checkBitbucketCredentials();
  await checkAnthropicCredentials();
  checkPortAvailability();

  displaySummary();
}

// Run validation
validate().catch(error => {
  console.error(`\n${red}❌ Validation failed with error:${reset}`, error);
  process.exit(1);
});

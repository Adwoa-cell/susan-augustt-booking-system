module.exports = {
  apps: [{
    name: 'susan-booking-api',
    cwd: './server',
    script: 'src/index.js',
    instances: 1,
    exec_mode: 'fork',
    env: { NODE_ENV: 'production', PORT: 4000 }
  }]
};

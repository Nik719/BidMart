// Tests run against a real MongoDB replica set (transactions need one). Defaults to a local single-node
// set; override with TEST_MONGO_URL. Each file gets a clean database.
process.env.NODE_ENV = 'test'
process.env.MONGO_URL = process.env.TEST_MONGO_URL ?? 'mongodb://localhost:27017/bidmart_test?replicaSet=rs0'
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-123'
process.env.DEMO_OTP = '123456'
delete process.env.REDIS_URL
process.env.UPLOAD_DIR = `${process.env.TMPDIR ?? '/tmp'}/bidmart-test-uploads`
process.env.PUBLIC_URL = 'http://api.test'

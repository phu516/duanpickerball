import test from 'node:test';
import assert from 'node:assert/strict';
import { registrationError } from './registrationValidation.js';
const valid={username:'guest_1',fullName:'Khách mới',phone:'0900000001',email:'guest@example.com',password:'valid-password'};
test('registration checks match server input rules before requesting email',()=>{
  assert.equal(registrationError(valid),'');
  for(const invalid of [{username:'a!'},{fullName:' '},{phone:'123'},{email:'abc'},{password:'short'},{password:'á'.repeat(37)}])
    assert.notEqual(registrationError({...valid,...invalid}),'');
});

import {defineConfig} from '@playwright/test';
const baseURL = 'http://localhost:' + (process.env.PORT || '5176');
export default defineConfig({
  testDir:'./tests/browser',timeout:30000,expect:{timeout:15000},workers:1,
  reporter:[['list'],['html',{open:'never'}]],
  use:{baseURL,channel:'msedge',headless:true,viewport:{width:1440,height:1000},screenshot:'only-on-failure',trace:'retain-on-failure'},
  webServer:{command:'npm run dev',url:baseURL,reuseExistingServer:true,timeout:30000}
});

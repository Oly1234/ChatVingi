#!/usr/bin/env python3
"""
Backend API Testing for Vingi Têxtil System
Tests the production Firebase deployment at https://agenda-44f53.web.app
"""

import requests
import json
import sys
from datetime import datetime

class VingiAPITester:
    def __init__(self, base_url="https://agenda-44f53.web.app"):
        self.base_url = base_url
        self.admin_token = None
        self.tests_run = 0
        self.tests_passed = 0
        self.session_id = f"test-{datetime.now().strftime('%Y%m%d-%H%M%S')}"
        
    def log(self, message):
        print(f"[{datetime.now().strftime('%H:%M:%S')}] {message}")
        
    def run_test(self, name, method, endpoint, expected_status, data=None, headers=None):
        """Run a single API test"""
        url = f"{self.base_url}/{endpoint}"
        test_headers = {'Content-Type': 'application/json'}
        if headers:
            test_headers.update(headers)
            
        self.tests_run += 1
        self.log(f"🔍 Testing {name}...")
        self.log(f"   URL: {url}")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=test_headers, timeout=30)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=test_headers, timeout=30)
            elif method == 'DELETE':
                response = requests.delete(url, headers=test_headers, timeout=30)
                
            success = response.status_code == expected_status
            if success:
                self.tests_passed += 1
                self.log(f"✅ PASSED - Status: {response.status_code}")
                try:
                    resp_json = response.json()
                    if 'error' in resp_json:
                        self.log(f"   Response contains error: {resp_json['error']}")
                except:
                    pass
            else:
                self.log(f"❌ FAILED - Expected {expected_status}, got {response.status_code}")
                try:
                    error_text = response.text[:200]
                    self.log(f"   Response: {error_text}")
                except:
                    pass
                    
            return success, response
            
        except requests.exceptions.Timeout:
            self.log(f"❌ FAILED - Request timeout (30s)")
            return False, None
        except Exception as e:
            self.log(f"❌ FAILED - Error: {str(e)}")
            return False, None
    
    def test_config_endpoint(self):
        """Test /api/config endpoint"""
        success, response = self.run_test(
            "Config Endpoint",
            "GET", 
            "api/config",
            200
        )
        
        if success and response:
            try:
                config = response.json()
                self.log(f"   Config loaded: {len(config.get('ui', {}).get('chips', []))} chips available")
                return config
            except:
                self.log("   Warning: Config response not valid JSON")
        return None
    
    def test_admin_login(self, password="v1ng1t3x"):
        """Test admin login"""
        success, response = self.run_test(
            "Admin Login",
            "POST",
            "api/admin/login", 
            200,
            data={"password": password}
        )
        
        if success and response:
            try:
                result = response.json()
                if result.get('ok'):
                    self.admin_token = password
                    self.log("   Admin login successful")
                    return True
                else:
                    self.log(f"   Admin login failed: {result.get('error', 'Unknown error')}")
            except:
                self.log("   Admin login response not valid JSON")
        return False
    
    def test_chat_endpoint(self):
        """Test /api/chat endpoint"""
        success, response = self.run_test(
            "Chat Endpoint - Initial Message",
            "POST",
            "api/chat",
            200,
            data={
                "sessionId": self.session_id,
                "message": "iniciar",
                "meta": {"status": "new"}
            }
        )
        
        if success and response:
            try:
                chat_response = response.json()
                self.log(f"   Chat response: {chat_response.get('response', 'No response')[:100]}...")
                if 'chips' in chat_response:
                    self.log(f"   Chips available: {len(chat_response['chips'])}")
                return chat_response
            except:
                self.log("   Chat response not valid JSON")
        return None
    
    def test_chat_category_selection(self):
        """Test selecting a category in chat"""
        success, response = self.run_test(
            "Chat Category Selection",
            "POST", 
            "api/chat",
            200,
            data={
                "sessionId": self.session_id,
                "message": "Atendimento Geral/Outros",
                "meta": {"status": "awaiting_category", "category": "ATENDIMENTO"}
            }
        )
        
        if success and response:
            try:
                chat_response = response.json()
                self.log(f"   Category selection response: {chat_response.get('response', 'No response')[:100]}...")
                return chat_response
            except:
                self.log("   Category selection response not valid JSON")
        return None
    
    def test_conversations_list(self):
        """Test listing conversations (admin required)"""
        if not self.admin_token:
            self.log("⚠️  Skipping conversations test - no admin token")
            return None
            
        success, response = self.run_test(
            "List Conversations",
            "GET",
            "api/conversations",
            200,
            headers={"x-admin-pass": self.admin_token}
        )
        
        if success and response:
            try:
                conversations = response.json()
                self.log(f"   Found {len(conversations)} conversations")
                return conversations
            except:
                self.log("   Conversations response not valid JSON")
        return None
    
    def run_all_tests(self):
        """Run all backend tests"""
        self.log("🚀 Starting Vingi Têxtil Backend API Tests")
        self.log(f"   Testing against: {self.base_url}")
        self.log(f"   Session ID: {self.session_id}")
        
        # Test 1: Config endpoint
        config = self.test_config_endpoint()
        
        # Test 2: Admin login
        admin_success = self.test_admin_login()
        
        # Test 3: Chat endpoint
        chat_response = self.test_chat_endpoint()
        
        # Test 4: Chat category selection
        category_response = self.test_chat_category_selection()
        
        # Test 5: Conversations list (if admin login worked)
        conversations = self.test_conversations_list()
        
        # Summary
        self.log("\n" + "="*50)
        self.log(f"📊 TEST SUMMARY")
        self.log(f"   Tests Run: {self.tests_run}")
        self.log(f"   Tests Passed: {self.tests_passed}")
        self.log(f"   Success Rate: {(self.tests_passed/self.tests_run*100):.1f}%")
        
        # Critical issues
        critical_issues = []
        if not config:
            critical_issues.append("Config endpoint failed - app won't load properly")
        if not admin_success:
            critical_issues.append("Admin login failed with password 'v1ng1t3x'")
        if not chat_response:
            critical_issues.append("Chat endpoint returns 500 - AI integration broken")
            
        if critical_issues:
            self.log("\n🚨 CRITICAL ISSUES FOUND:")
            for issue in critical_issues:
                self.log(f"   - {issue}")
        else:
            self.log("\n✅ No critical issues found in backend APIs")
            
        return {
            "tests_run": self.tests_run,
            "tests_passed": self.tests_passed,
            "success_rate": self.tests_passed/self.tests_run*100,
            "critical_issues": critical_issues,
            "config_working": config is not None,
            "admin_login_working": admin_success,
            "chat_working": chat_response is not None
        }

def main():
    tester = VingiAPITester()
    results = tester.run_all_tests()
    
    # Return appropriate exit code
    if results["critical_issues"]:
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <Security/Security.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

// Access credentials are acquired by the user in a dedicated web view, not
// through the app's JS bridge. Store only the exact relay's session cookies.
typedef void (*OGAccessCompletion)(void *, bool);
static NSString *const OGAccessService = @"dev.estopia.nightgilt.relay-access";

static NSURL *OGOrigin(const char *origin) {
    if (!origin) return nil;
    NSURL *url = [NSURL URLWithString:[NSString stringWithUTF8String:origin]];
    if (![url.scheme isEqualToString:@"https"] || !url.host.length ||
        url.user || url.password || url.query || url.fragment ||
        (url.path.length && ![url.path isEqualToString:@"/"])) return nil;
    return url;
}

static NSMutableDictionary *OGQuery(NSURL *url) {
    return [@{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,
        (__bridge id)kSecAttrService:OGAccessService,
        (__bridge id)kSecAttrAccount:url.host,
        (__bridge id)kSecAttrSynchronizable:@NO} mutableCopy];
}

char *og_relay_access_cookie(const char *origin) {
    NSURL *url = OGOrigin(origin);
    if (!url) return NULL;
    NSMutableDictionary *query = OGQuery(url);
    query[(__bridge id)kSecReturnData] = @YES;
    query[(__bridge id)kSecMatchLimit] = (__bridge id)kSecMatchLimitOne;
    CFTypeRef result = NULL;
    if (SecItemCopyMatching((__bridge CFDictionaryRef)query, &result) != errSecSuccess) return NULL;
    NSData *data = CFBridgingRelease(result);
    NSString *cookie = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    return cookie.length ? strdup(cookie.UTF8String) : NULL;
}

void og_relay_access_free(char *value) { free(value); }

static BOOL OGSave(NSURL *url, NSString *cookie) {
    NSData *data = [cookie dataUsingEncoding:NSUTF8StringEncoding];
    if (!data.length || data.length > 16384) return NO;
    NSMutableDictionary *query = OGQuery(url);
    NSDictionary *update = @{(__bridge id)kSecValueData:data};
    OSStatus status = SecItemUpdate((__bridge CFDictionaryRef)query, (__bridge CFDictionaryRef)update);
    if (status == errSecItemNotFound) {
        [query addEntriesFromDictionary:update];
        query[(__bridge id)kSecAttrAccessible] = (__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;
        status = SecItemAdd((__bridge CFDictionaryRef)query, NULL);
    }
    return status == errSecSuccess;
}

static BOOL OGClear(NSURL *url) {
    OSStatus status = SecItemDelete((__bridge CFDictionaryRef)OGQuery(url));
    return status == errSecSuccess || status == errSecItemNotFound;
}

@interface OGRelayAccess : UIViewController <WKNavigationDelegate>
@property(nonatomic, strong) NSURL *origin;
@property(nonatomic, strong) WKWebView *browser;
@property(nonatomic, assign) OGAccessCompletion completion;
@property(nonatomic, assign) void *context;
@property(nonatomic, strong) NSTimer *deadline;
@property(nonatomic) BOOL done;
@property(nonatomic) BOOL readingCookies;
- (void)finish:(BOOL)success;
@end

@implementation OGRelayAccess
- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = UIColor.systemBackgroundColor;
    self.navigationItem.title = @"Relay sign-in";
    self.navigationItem.leftBarButtonItem = [[UIBarButtonItem alloc]
        initWithBarButtonSystemItem:UIBarButtonSystemItemCancel target:self action:@selector(cancel)];
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    self.browser = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
    self.browser.navigationDelegate = self;
    self.browser.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:self.browser];
    [NSLayoutConstraint activateConstraints:@[
        [self.browser.topAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.topAnchor],
        [self.browser.bottomAnchor constraintEqualToAnchor:self.view.bottomAnchor],
        [self.browser.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [self.browser.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor]]];
    NSURL *health = [NSURL URLWithString:@"/v1/health" relativeToURL:self.origin].absoluteURL;
    [self.browser loadRequest:[NSURLRequest requestWithURL:health cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:30]];
    __weak OGRelayAccess *weakSelf = self;
    self.deadline = [NSTimer scheduledTimerWithTimeInterval:300 repeats:NO block:^(__unused NSTimer *t) {
        [weakSelf finish:NO];
    }];
}

- (void)cancel { [self finish:NO]; }

- (void)finish:(BOOL)success {
    if (self.done) return;
    self.done = YES;
    [self.deadline invalidate];
    self.deadline = nil;
    [self.browser stopLoading];
    self.browser.navigationDelegate = nil;
    OGAccessCompletion callback = self.completion;
    void *context = self.context;
    self.completion = NULL;
    self.context = NULL;
    [self dismissViewControllerAnimated:YES completion:^{
        if (callback) callback(context, success);
    }];
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = action.request.URL;
    NSString *host = url.host.lowercaseString;
    BOOL relay = [host isEqualToString:self.origin.host.lowercaseString];
    BOOL access = [host isEqualToString:@"cloudflareaccess.com"] || [host hasSuffix:@".cloudflareaccess.com"];
    BOOL challenge = [host isEqualToString:@"challenges.cloudflare.com"];
    BOOL allow = [url.scheme isEqualToString:@"https"] && !url.user && !url.password &&
        (relay || access || challenge) && action.targetFrame != nil;
    decisionHandler(allow ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    NSURL *url = webView.URL;
    if (self.done || self.readingCookies || ![url.scheme isEqualToString:@"https"] ||
        ![url.host.lowercaseString isEqualToString:self.origin.host.lowercaseString] ||
        ![url.path isEqualToString:@"/v1/health"]) return;
    self.readingCookies = YES;
    __weak OGRelayAccess *weakSelf = self;
    [webView.configuration.websiteDataStore.httpCookieStore getAllCookies:^(NSArray<NSHTTPCookie *> *cookies) {
        dispatch_async(dispatch_get_main_queue(), ^{
            OGRelayAccess *self = weakSelf;
            if (!self || self.done) return;
            self.readingCookies = NO;
            NSString *authorization = nil, *binding = nil;
            for (NSHTTPCookie *cookie in cookies) {
                NSString *domain = cookie.domain.lowercaseString;
                if ([domain hasPrefix:@"."]) domain = [domain substringFromIndex:1];
                if (![domain isEqualToString:self.origin.host.lowercaseString] ||
                    !cookie.secure || ![cookie.path isEqualToString:@"/"] ||
                    (cookie.expiresDate && [cookie.expiresDate timeIntervalSinceNow] <= 0)) continue;
                if ([cookie.name isEqualToString:@"CF_Authorization"]) authorization = cookie.value;
                if ([cookie.name isEqualToString:@"CF_Binding"]) binding = cookie.value;
            }
            if (!authorization.length) return;
            NSMutableString *header = [NSMutableString stringWithFormat:@"CF_Authorization=%@", authorization];
            if (binding.length) [header appendFormat:@"; CF_Binding=%@", binding];
            [self finish:OGSave(self.origin, header)];
        });
    }];
}
@end

bool og_relay_access_sign_in(void *pointer, const char *origin, void *context, OGAccessCompletion callback) {
    if (!pointer || !callback || ![NSThread isMainThread] ||
        UIApplication.sharedApplication.applicationState != UIApplicationStateActive) return false;
    NSURL *url = OGOrigin(origin);
    if (!url) return false;
    WKWebView *web = (__bridge WKWebView *)pointer;
    UIViewController *presenter = web.window.rootViewController;
    if (!presenter || presenter.presentedViewController || web.hidden) return false;
    // Re-authentication invalidates only this local saved session, never the relay record.
    if (!OGClear(url)) return false;
    OGRelayAccess *sheet = [OGRelayAccess new];
    sheet.origin = url;
    sheet.context = context;
    sheet.completion = callback;
    UINavigationController *nav = [[UINavigationController alloc] initWithRootViewController:sheet];
    nav.modalPresentationStyle = UIModalPresentationFormSheet;
    nav.modalInPresentation = YES;
    [presenter presentViewController:nav animated:YES completion:nil];
    return true;
}

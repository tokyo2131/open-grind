#import <Foundation/Foundation.h>
#import <UserNotifications/UserNotifications.h>
#include <stdio.h>
#include <stdlib.h>

@interface NotificationService : UNNotificationServiceExtension
@end

typedef void (^Completion)(UNNotificationContent *);
static Completion rustCompletion;

void og_nse_did_receive(UNNotificationRequest *request, Completion completion) {
    (void)request;
    rustCompletion = [completion copy];
}

// Keeps this regression harness linkable against the unpatched bridge.
void og_nse_time_will_expire(void) {}

static void require(BOOL result, const char *description) {
    if (result) return;
    fprintf(stderr, "FAIL: %s\n", description);
    exit(1);
}

static UNNotificationRequest *request(void) {
    UNMutableNotificationContent *content = [UNMutableNotificationContent new];
    content.title = @"Private sender";
    content.subtitle = @"Private subtitle";
    content.body = @"Private message";
    content.sound = UNNotificationSound.defaultSound;
    content.userInfo = @{@"private": @"metadata"};
    content.categoryIdentifier = @"private.reply";
    content.threadIdentifier = @"private.thread";
    return [UNNotificationRequest requestWithIdentifier:@"test" content:content trigger:nil];
}

int main(void) {
    @autoreleasepool {
        NotificationService *service = [NotificationService new];
        UNNotificationRequest *input = request();
        __block NSUInteger expiryCalls = 0;
        [service didReceiveNotificationRequest:input withContentHandler:^(UNNotificationContent *content) {
            expiryCalls++;
            require([content.body isEqualToString:@"New notification"], "expiry produces a generic alert");
            require(content.title.length == 0 && content.subtitle.length == 0, "expiry drops the original title and subtitle");
            require(content.userInfo.count == 0 && content.attachments.count == 0, "expiry drops the original payload");
            require(content.categoryIdentifier.length == 0 && content.threadIdentifier.length == 0, "expiry drops actions and conversation identifiers");
            require(content.sound == nil, "expiry is silent");
            if (@available(macOS 12.0, iOS 15.0, *)) {
                require(content.interruptionLevel == UNNotificationInterruptionLevelPassive, "expiry is passive");
            }
        }];
        [service serviceExtensionTimeWillExpire];
        [service serviceExtensionTimeWillExpire];
        rustCompletion(input.content);
        require(expiryCalls == 1, "expiry and a late Rust callback complete exactly once");

        __block NSUInteger normalCalls = 0;
        UNMutableNotificationContent *classified = [UNMutableNotificationContent new];
        classified.body = @"Classified by Rust";
        [service didReceiveNotificationRequest:input withContentHandler:^(UNNotificationContent *content) {
            normalCalls++;
            require(content == classified, "normal completion preserves the classified content");
        }];
        rustCompletion(classified);
        [service serviceExtensionTimeWillExpire];
        require(normalCalls == 1, "normal completion and late expiry complete exactly once");

        for (NSUInteger i = 0; i < 100; i++) {
            NotificationService *race = [NotificationService new];
            NSObject *counterLock = [NSObject new];
            __block NSUInteger calls = 0;
            [race didReceiveNotificationRequest:input withContentHandler:^(UNNotificationContent *content) {
                (void)content;
                @synchronized (counterLock) { calls++; }
            }];
            Completion normal = rustCompletion;
            dispatch_apply(2, dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^(size_t index) {
                if (index == 0) normal(classified);
                else [race serviceExtensionTimeWillExpire];
            });
            require(calls == 1, "racing callbacks complete exactly once");
        }
        puts("PASS: normal completion, redacted expiry and 100 completion races");
    }
}

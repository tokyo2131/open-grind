#import <CallKit/CallKit.h>
#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#include <stdbool.h>
#include <string.h>

@interface OGCallKit : NSObject <CXProviderDelegate>
@property(nonatomic, strong) CXProvider *provider;
@property(nonatomic, strong) CXCallController *controller;
@property(nonatomic, copy) NSString *pendingAction;
@property(nonatomic, strong) NSUUID *currentCall;
@end

@implementation OGCallKit
- (instancetype)init {
    if ((self = [super init])) {
        CXProviderConfiguration *config =
            [[CXProviderConfiguration alloc] initWithLocalizedName:@"Nightgilt"];
        config.supportsVideo = YES;
        config.maximumCallsPerCallGroup = 1;
        config.supportedHandleTypes = [NSSet setWithObject:@(CXHandleTypeGeneric)];
        self.provider = [[CXProvider alloc] initWithConfiguration:config];
        [self.provider setDelegate:self queue:nil];
        self.controller = [[CXCallController alloc] init];
    }
    return self;
}

- (void)providerDidReset:(CXProvider *)provider {
    self.currentCall = nil;
    self.pendingAction = @"reset";
}

- (void)provider:(CXProvider *)provider performAnswerCallAction:(CXAnswerCallAction *)action {
    self.pendingAction = @"answer";
    [action fulfill];
}

- (void)provider:(CXProvider *)provider performEndCallAction:(CXEndCallAction *)action {
    self.pendingAction = @"end";
    self.currentCall = nil;
    [action fulfill];
}

- (void)provider:(CXProvider *)provider performStartCallAction:(CXStartCallAction *)action {
    self.currentCall = action.callUUID;
    [self.provider reportOutgoingCallWithUUID:action.callUUID startedConnectingAtDate:[NSDate date]];
    [action fulfill];
}
@end

static OGCallKit *og_callkit(void) {
    static OGCallKit *kit;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        kit = [[OGCallKit alloc] init];
    });
    return kit;
}

static NSUUID *og_uuid(const char *value) {
    if (value == NULL) return [NSUUID UUID];
    NSString *text = [NSString stringWithUTF8String:value];
    NSUUID *uuid = [[NSUUID alloc] initWithUUIDString:text];
    return uuid ?: [NSUUID UUID];
}

static void og_on_main(void (^work)(void)) {
    if (NSThread.isMainThread) work();
    else dispatch_sync(dispatch_get_main_queue(), work);
}

bool og_callkit_report_incoming(const char *uuid, const char *handle, bool video) {
    __block bool ok = false;
    og_on_main(^{
    OGCallKit *kit = og_callkit();
    NSUUID *call = og_uuid(uuid);
    CXCallUpdate *update = [[CXCallUpdate alloc] init];
    update.remoteHandle = [[CXHandle alloc] initWithType:CXHandleTypeGeneric
                                                   value:handle ? [NSString stringWithUTF8String:handle] : @"Nightgilt"];
    update.hasVideo = video;
    kit.currentCall = call;
    [kit.provider reportNewIncomingCallWithUUID:call
                                         update:update
                                     completion:^(NSError *error){
                                     }];
    ok = true;
    });
    return ok;
}

bool og_callkit_start_outgoing(const char *uuid, const char *handle, bool video) {
    __block bool ok = false;
    og_on_main(^{
    OGCallKit *kit = og_callkit();
    NSUUID *call = og_uuid(uuid);
    CXHandle *remote = [[CXHandle alloc] initWithType:CXHandleTypeGeneric
                                                value:handle ? [NSString stringWithUTF8String:handle] : @"Nightgilt"];
    CXStartCallAction *start = [[CXStartCallAction alloc] initWithCallUUID:call handle:remote];
    start.video = video;
    CXTransaction *transaction = [[CXTransaction alloc] initWithAction:start];
    [kit.controller requestTransaction:transaction completion:^(NSError *error){
    }];
    kit.currentCall = call;
    ok = true;
    });
    return ok;
}

bool og_callkit_end(const char *uuid) {
    __block bool ok = false;
    og_on_main(^{
    OGCallKit *kit = og_callkit();
    NSUUID *call = uuid ? og_uuid(uuid) : kit.currentCall;
    if (call == nil) return;
    CXEndCallAction *end = [[CXEndCallAction alloc] initWithCallUUID:call];
    CXTransaction *transaction = [[CXTransaction alloc] initWithAction:end];
    [kit.controller requestTransaction:transaction completion:^(NSError *error){
    }];
    [kit.provider reportCallWithUUID:call endedAtDate:[NSDate date] reason:CXCallEndedReasonRemoteEnded];
    kit.currentCall = nil;
    ok = true;
    });
    return ok;
}

const char *og_callkit_take_action(void) {
    static char buffer[16];
    OGCallKit *kit = og_callkit();
    NSString *action = kit.pendingAction;
    kit.pendingAction = nil;
    if (action.length == 0) return NULL;
    strlcpy(buffer, action.UTF8String, sizeof(buffer));
    return buffer;
}

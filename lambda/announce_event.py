import os
import boto3

sns = boto3.client("sns")
TOPIC_ARN = os.environ["EVENT_UPDATES_TOPIC_ARN"]

def handler(event, context):
    #this loop is to check if aws sent many table cahnges at once
    for record in event["Records"]:
        #check if the record is a new event
        if record["eventName"] != "INSERT":
            continue

        #get the new event's data
        new = record["dynamodb"]["NewImage"]
        name = new["name"]["S"]
        starts_at = new["starts_at"]["S"]
        capacity = new["capacity"]["N"]

        # Send a message to the event update topic and it will also email everyone
        sns.publish(
            TopicArn=TOPIC_ARN,
            Subject=f"New event: {name}"[:99],
            Message=(
                f"A new chapter event was posted.\n\n"
                f"Event: {name}\n"
                f"Starts: {starts_at} (UTC)\n"
                f"Capacity: {capacity}\n\n"
                f"Open the app to join."
            ),
        )